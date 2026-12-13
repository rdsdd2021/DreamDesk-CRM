"use client";

import React, { useState, useRef } from "react";
import Papa from "papaparse";
import { uploadCsvInChunks } from "@/lib/utils/chunkedUpload";
import { Campaign, SchemaMeta } from "@/types/crm";
import { appToast } from "@/components/ui/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Input } from "@/components/ui/input";
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Target,
  ShieldCheck,
  ArrowRight,
  Download,
  Trash2,
  RefreshCw,
  SlidersHorizontal,
  Table as TableIcon,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ImportWorkspaceProps {
  campaigns: Campaign[];
  schemaMeta: SchemaMeta[];
  onImportComplete: (count: number, newHeaders: string[]) => void;
  onNavigateToLeads: () => void;
}

const STANDARD_FIELD_OPTIONS = [
  { group: "Core Lead Fields", options: [
    { value: "name", label: "Student Full Name (Core)" },
    { value: "phone", label: "Primary Phone Number (Core)" },
    { value: "email", label: "Email Address (Core)" },
    { value: "status", label: "Lead Status (Core)" },
    { value: "campaign_id", label: "Campaign ID (Core)" },
  ]},
  { group: "Academic & Profile Attributes", options: [
    { value: "score", label: "Marks / 12th Percentage / CGPA" },
    { value: "stream", label: "Academic Stream (Science, Commerce, Arts)" },
    { value: "school", label: "School / Institution Name" },
    { value: "board", label: "Education Board (CBSE, ICSE, State)" },
    { value: "city", label: "Student City / Town" },
    { value: "parent_phone", label: "Parent / Guardian Contact" },
    { value: "preferred_branch", label: "Preferred Course / Branch" },
    { value: "jee_percentile", label: "Entrance Exam Score / JEE" },
    { value: "hostel_required", label: "Hostel Requirement (Yes/No)" },
    { value: "scholarship_eligible", label: "Scholarship Tier" },
  ]},
];

// Helper to auto-match CSV headers to target fields
function autoDetectFieldMapping(csvHeaders: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};

  const rules: { target: string; patterns: RegExp[] }[] = [
    { target: "name", patterns: [/^(student|candidate|applicant)?_?name$/i, /^full_?name$/i, /^name$/i] },
    { target: "phone", patterns: [/^(mobile|phone|contact|whatsapp|cell|tel)(_?no|_?number)?$/i, /^phone_?number$/i] },
    { target: "email", patterns: [/^(email|e_mail|student_email|mail)(_?id|_?address)?$/i] },
    { target: "status", patterns: [/^(status|stage|lead_status)$/i] },
    { target: "score", patterns: [/^(score|percentage|percent|marks|12th_percent|cgpa)$/i, /marks/i, /percent/i] },
    { target: "stream", patterns: [/^(stream|branch|course|discipline)$/i] },
    { target: "school", patterns: [/^(school|college|institute|institution)(_?name)?$/i] },
    { target: "board", patterns: [/^(board|education_board)$/i] },
    { target: "city", patterns: [/^(city|town|district|location|state|region)$/i] },
    { target: "parent_phone", patterns: [/^(parent|guardian|father|mother)(_?phone|_?mobile|_?contact)?$/i] },
    { target: "preferred_branch", patterns: [/^(preferred_branch|desired_branch|target_course)$/i] },
    { target: "jee_percentile", patterns: [/^(jee|percentile|rank|entrance)$/i] },
    { target: "hostel_required", patterns: [/^(hostel|accommodation)$/i] },
  ];

  csvHeaders.forEach((header) => {
    const clean = header.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    let matched = false;

    for (const rule of rules) {
      if (rule.patterns.some((p) => p.test(clean) || p.test(header.trim()))) {
        mapping[header] = rule.target;
        matched = true;
        break;
      }
    }

    if (!matched) {
      // Default to keeping column name as dynamic attribute
      mapping[header] = clean;
    }
  });

  return mapping;
}

export function ImportWorkspace({
  campaigns,
  schemaMeta,
  onImportComplete,
  onNavigateToLeads,
}: ImportWorkspaceProps) {
  // Progressive UI State
  const [showPreview, setShowPreview] = useState(false);

  // File & Data State
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<Record<string, any>[]>([]);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [fieldMapping, setFieldMapping] = useState<Record<string, string>>({});
  const [customKeyInputs, setCustomKeyInputs] = useState<Record<string, string>>({});

  // Options State
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("none");
  const [defaultStatus, setDefaultStatus] = useState<string>("New");
  const [duplicateMode, setDuplicateMode] = useState<"skip" | "merge" | "allow">("skip");
  const [sourceName, setSourceName] = useState("CSV Ingestion");

  // Ingestion State
  const [isImporting, setIsImporting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    skippedDuplicates: number;
    newHeadersFound: string[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = (selectedFile: File) => {
    if (!selectedFile.name.toLowerCase().endsWith(".csv") && selectedFile.type !== "text/csv") {
      setError("Please select a valid CSV file (.csv).");
      return;
    }

    setFile(selectedFile);
    setSourceName(selectedFile.name.replace(/\.[^/.]+$/, ""));
    setError(null);

    // Parse only a 25-row preview so 60MB+ files detect headers instantaneously
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      preview: 25,
      complete: (results) => {
        if (results.errors.length > 0 && results.data.length === 0) {
          setError("Failed to parse CSV file. Please verify file format.");
          return;
        }

        const data = results.data as Record<string, any>[];
        setParsedData(data);

        if (data.length > 0) {
          const headers = Object.keys(data[0]);
          setCsvHeaders(headers);
          const autoMap = autoDetectFieldMapping(headers);
          setFieldMapping(autoMap);
          setImportResult(null);
        } else {
          setError("CSV file contains no data rows.");
        }
      },
      error: (err) => {
        setError(err.message || "Failed to read CSV file.");
      },
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      processFile(selectedFile);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const droppedFiles = e.dataTransfer.files;
    if (droppedFiles && droppedFiles.length > 0) {
      processFile(droppedFiles[0]);
    }
  };

  const handleMappingChange = (csvCol: string, targetValue: string) => {
    setFieldMapping((prev) => ({
      ...prev,
      [csvCol]: targetValue,
    }));
  };

  const handleCustomKeySave = (csvCol: string, keyName: string) => {
    const cleanKey = keyName.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_");
    if (!cleanKey) return;
    setFieldMapping((prev) => ({
      ...prev,
      [csvCol]: cleanKey,
    }));
  };

  // Build 5-row live preview
  const previewRows = parsedData.slice(0, 5).map((row, idx) => {
    let name: string = "";
    let phone: string = "";
    let email: string = "";
    let status: string = defaultStatus;
    const attributes: Record<string, string> = {};

    for (const [csvCol, rawVal] of Object.entries(row)) {
      const target = fieldMapping[csvCol];
      if (!target || target === "__skip__") continue;
      const strVal = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : "";
      if (!strVal) continue;

      if (target === "name") name = strVal;
      else if (target === "phone") phone = strVal;
      else if (target === "email") email = strVal;
      else if (target === "status") status = strVal;
      else attributes[target] = strVal;
    }

    return {
      index: idx + 1,
      name: name || "—",
      phone: phone || "—",
      email: email || "—",
      status,
      attributes,
    };
  });

  const isPhoneMapped = Object.values(fieldMapping).includes("phone");
  const isNameMapped = Object.values(fieldMapping).includes("name");

  // Execute Ingestion
  const handleExecuteImport = async () => {
    if (!file) return;

    setIsImporting(true);
    setUploadProgress(0);
    setError(null);

    try {
      const data = await uploadCsvInChunks(
        file,
        {
          sourceName: sourceName.trim() || file.name || "Batch CSV Import",
          campaignId: selectedCampaignId === "none" ? undefined : selectedCampaignId,
          skipDuplicates: duplicateMode !== "allow",
          duplicateMode,
          fieldMapping,
          defaultStatus,
        },
        (pct) => setUploadProgress(pct)
      );

      window.dispatchEvent(new CustomEvent("background-job-queued", { detail: data?.job }));

      const queuedCount = data?.estimatedRows ?? parsedData.length;
      setImportResult({
        importedCount: queuedCount,
        skippedDuplicates: 0,
        newHeadersFound: [],
      });

      appToast.success(`Queued ${queuedCount.toLocaleString()} leads for background ingestion.`);
      onImportComplete(0, []);
    } catch (err: any) {
      setError(err.message || "Failed to import leads");
    } finally {
      setIsImporting(false);
      setUploadProgress(0);
    }
  };

  const downloadSampleTemplate = () => {
    const csvContent =
      "Candidate Name,Mobile Number,Email Address,12th Score,Stream,School Name,City,Parent Contact\n" +
      "Rohan Deshmukh,+91 9820112345,rohan.deshmukh@gmail.com,88.5%,Science (PCM),Delhi Public School,Mumbai,+91 9820199999\n" +
      "Priya Sen,+91 9433012345,priya.sen@gmail.com,92.0%,Commerce with Maths,La Martiniere,Kolkata,+91 9433099999\n" +
      "Kavita Reddy,+91 9848012345,kavita.reddy@gmail.com,84.0%,Humanities / Arts,Hyderabad Public School,Hyderabad,+91 9848099999\n";

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "dreamdesk_leads_sample_template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setFile(null);
    setParsedData([]);
    setCsvHeaders([]);
    setFieldMapping({});
    setImportResult(null);
    setError(null);
    setShowPreview(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="space-y-3 max-w-6xl mx-auto pb-16">
      {/* Compact Workspace Header */}
      <div className="bg-card border border-border rounded-lg px-3.5 py-2.5 shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-1.5 text-primary font-semibold text-[11px] tracking-wider uppercase">
            <Upload className="w-3.5 h-3.5" />
            <span>Batch CSV Lead Ingestion</span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Upload spreadsheets with auto-matched columns, phone deduplication, and dynamic schema registration.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={downloadSampleTemplate}
          className="h-8 text-xs gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Sample CSV</span>
        </Button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive flex items-center gap-2 text-xs animate-in fade-in duration-150">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="font-semibold">{error}</span>
        </div>
      )}

      {/* Inline Ingestion Status Banner (replaces Step 3 summary screen) */}
      {importResult && (
        <div className="p-3 rounded-lg bg-card border border-border shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs animate-in fade-in duration-150">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-muted text-muted-foreground border border-border/80 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-foreground flex items-center gap-2 flex-wrap">
                <span>Ingestion Queued — {importResult.importedCount.toLocaleString()} rows streaming to CRM</span>
                <StatusDotBadge tone="positive">Queued</StatusDotBadge>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Leads are being processed in the background and will appear in Leads Workspace shortly.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleReset}
              className="h-7 text-xs gap-1 cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              <span>Import Another</span>
            </Button>
            <Button
              size="sm"
              onClick={onNavigateToLeads}
              className="h-7 px-3 text-xs font-semibold gap-1 cursor-pointer"
            >
              <span>Go to Leads</span>
              <ArrowRight className="w-3 h-3" />
            </Button>
            <button
              type="button"
              onClick={() => setImportResult(null)}
              className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Dismiss status"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* File Dropzone OR Active File Summary Bar */}
      {!file ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            "border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-all bg-card group shadow-none",
            isDragging
              ? "border-primary bg-primary/10 ring-2 ring-primary/20 scale-[1.005]"
              : "border-border hover:border-primary/60 hover:bg-muted/30"
          )}
        >
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <div
              className={cn(
                "w-10 h-10 rounded-xl text-primary flex items-center justify-center shrink-0 transition-transform",
                isDragging
                  ? "bg-primary text-primary-foreground scale-110 shadow-md animate-bounce"
                  : "bg-primary/10 group-hover:scale-105"
              )}
            >
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="text-center sm:text-left">
              <h3 className="text-xs sm:text-sm font-bold text-foreground">
                {isDragging ? "Drop your CSV file here to start parsing!" : "Click to select or drag & drop your CSV spreadsheet"}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Supports 50,000+ rows. Custom columns are auto-detected and mapped below.
              </p>
            </div>
            <Button size="sm" variant={isDragging ? "default" : "outline"} className="h-8 text-xs gap-1.5 pointer-events-none sm:ml-2">
              <Upload className="w-3.5 h-3.5" />
              <span>{isDragging ? "Release to Drop" : "Browse CSV"}</span>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-card border border-border shadow-none gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-muted text-muted-foreground border border-border/80 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-foreground flex items-center gap-1.5 flex-wrap">
                <span className="truncate max-w-[260px]">{file.name}</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {parsedData.length.toLocaleString()} Preview Rows
                </Badge>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {csvHeaders.length} Columns
                </Badge>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Configure mapping and settings below, then queue ingestion.
              </div>
            </div>
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={handleReset}
            className="h-7 text-xs gap-1 text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Change File</span>
          </Button>
        </div>
      )}

      {/* Ingestion Settings & Controls (Always Accessible) */}
      <div className="bg-card border border-border rounded-lg p-3.5 shadow-none space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Campaign Attribution */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
              <Target className="w-3 h-3 text-primary" />
              <span>Campaign Attribution</span>
            </label>
            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="none">Direct / Organic (No Campaign)</option>
              {campaigns.map((camp) => (
                <option key={camp.id} value={camp.id}>
                  {camp.name} ({camp.channel})
                </option>
              ))}
            </select>
          </div>

          {/* Default Status */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
              <Layers className="w-3 h-3 text-primary" />
              <span>Default Lead Status</span>
            </label>
            <select
              value={defaultStatus}
              onChange={(e) => setDefaultStatus(e.target.value)}
              className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="New">New (Uncontacted)</option>
              <option value="Contacted">Contacted</option>
              <option value="Interested">Interested / Qualified</option>
              <option value="Follow-up">Follow-up Scheduled</option>
            </select>
          </div>

          {/* Source Name Tag */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">
              Source / Batch Tag
            </label>
            <Input
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="e.g. Education Fair 2026 Batch"
              className="h-8 text-xs rounded-md border-border"
            />
          </div>

          {/* Deduplication Mode */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-muted-foreground" />
              <span>Duplicate Handling</span>
            </label>
            <select
              value={duplicateMode}
              onChange={(e) => setDuplicateMode(e.target.value as "skip" | "merge" | "allow")}
              className="w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs font-medium text-foreground cursor-pointer"
            >
              <option value="skip">Skip Duplicates (Default)</option>
              <option value="merge">Merge Missing Fields</option>
              <option value="allow">Import Anyway (Flag Radar)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Progressive Mapping & Preview (Shown once CSV is selected) */}
      {file && csvHeaders.length > 0 && (
        <div className="space-y-3">
          {/* Validation Warnings */}
          {(!isPhoneMapped || !isNameMapped) && (
            <div className="p-2.5 rounded-xl bg-muted/50 border border-border/80 text-foreground flex items-center gap-2 text-xs">
              <StatusDotBadge tone="warning">Attention</StatusDotBadge>
              <span>
                {!isPhoneMapped && "You have not mapped a Phone Number column. Phone is recommended for deduplication."}
                {!isNameMapped && " You have not mapped a Student Name column."}
              </span>
            </div>
          )}

          {/* Interactive Mapping Grid with max-h scroll container */}
          <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
            <div className="px-3.5 py-2.5 bg-muted/30 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-bold text-foreground">
                  Column Field Mapping Configuration
                </span>
              </div>
              <Badge variant="secondary" className="text-[10px]">
                {Object.values(fieldMapping).filter((v) => v !== "__skip__").length} of {csvHeaders.length} Mapped
              </Badge>
            </div>

            <div className="grid grid-cols-12 gap-3 px-3.5 py-2 bg-muted/10 border-b border-border/60 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <div className="col-span-4">CSV Column Header</div>
              <div className="col-span-3">Sample Value (Row 1)</div>
              <div className="col-span-5">Maps To CRM Field</div>
            </div>

            <div className="max-h-[320px] overflow-y-auto divide-y divide-border/60">
              {csvHeaders.map((header) => {
                const sampleVal = parsedData[0]?.[header];
                const currentMapped = fieldMapping[header] || "";
                const isSkipped = currentMapped === "__skip__";

                return (
                  <div
                    key={header}
                    className={`grid grid-cols-12 gap-3 px-3.5 py-1.5 items-center text-xs transition-colors ${
                      isSkipped ? "opacity-50 bg-muted/10" : "hover:bg-muted/15"
                    }`}
                  >
                    {/* CSV Header */}
                    <div className="col-span-4 flex items-center gap-2 truncate">
                      <div className="font-semibold text-foreground truncate" title={header}>
                        {header}
                      </div>
                    </div>

                    {/* Sample Value */}
                    <div className="col-span-3 text-muted-foreground truncate font-mono text-[11px]">
                      {sampleVal !== undefined && sampleVal !== null && String(sampleVal).trim() !== "" ? (
                        String(sampleVal)
                      ) : (
                        <span className="italic opacity-50">Empty</span>
                      )}
                    </div>

                    {/* Target Selector */}
                    <div className="col-span-5 flex items-center gap-2">
                      <select
                        value={currentMapped}
                        onChange={(e) => handleMappingChange(header, e.target.value)}
                        className="flex-1 h-7 rounded-md border border-border/80 bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      >
                        <option value="__skip__">❌ Do Not Import (Skip Column)</option>

                        {STANDARD_FIELD_OPTIONS.map((grp) => (
                          <optgroup key={grp.group} label={grp.group}>
                            {grp.options.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}

                        {/* Existing Dynamic Schema Fields */}
                        {schemaMeta.length > 0 && (
                          <optgroup label="Custom Dynamic Attributes">
                            {schemaMeta
                              .filter(
                                (m) =>
                                  !STANDARD_FIELD_OPTIONS.some((g) =>
                                    g.options.some((o) => o.value === m.key_name)
                                  )
                              )
                              .map((m) => (
                                <option key={m.key_name} value={m.key_name}>
                                  {m.display_label} ({m.key_name})
                                </option>
                              ))}
                          </optgroup>
                        )}

                        <optgroup label="Special Options">
                          <option value={header.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_")}>
                            ✨ Keep as New Attribute &quot;{header}&quot;
                          </option>
                        </optgroup>
                      </select>

                      {currentMapped && currentMapped !== "__skip__" && (
                        <Check className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Collapsible Live 5-Row Interactive Preview */}
          <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className="w-full px-3.5 py-2.5 bg-muted/30 flex items-center justify-between text-left hover:bg-muted/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <TableIcon className="w-3.5 h-3.5 text-primary" />
                <span className="text-xs font-bold text-foreground">
                  Live 5-Row Transformed Preview
                </span>
                <span className="text-[11px] text-muted-foreground hidden sm:inline">
                  Updates in real-time as you change mappings
                </span>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-primary">
                <span>{showPreview ? "Hide Preview" : "Show Preview"}</span>
                {showPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </div>
            </button>

            {showPreview && (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-left text-[13px] border-collapse">
                  <thead className="bg-muted/40 text-xs font-medium text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3 py-1.5 border-r border-border w-10">#</th>
                      <th className="px-3 py-1.5 border-r border-border">Name</th>
                      <th className="px-3 py-1.5 border-r border-border">Phone</th>
                      <th className="px-3 py-1.5 border-r border-border">Email</th>
                      <th className="px-3 py-1.5 border-r border-border">Status</th>
                      <th className="px-3 py-1.5">Mapped Dynamic Attributes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {previewRows.map((r) => (
                      <tr key={r.index} className="hover:bg-muted/15">
                        <td className="px-3 py-1.5 border-r border-border font-mono text-[11px] text-muted-foreground tabular-nums">{r.index}</td>
                        <td className="px-3 py-1.5 border-r border-border font-medium text-foreground">{r.name}</td>
                        <td className="px-3 py-1.5 border-r border-border font-mono text-muted-foreground tabular-nums">{r.phone}</td>
                        <td className="px-3 py-1.5 border-r border-border text-muted-foreground truncate max-w-[150px]">{r.email}</td>
                        <td className="px-3 py-1.5 border-r border-border">
                          <StatusDotBadge tone="neutral" className="text-[11px] font-medium">
                            {r.status}
                          </StatusDotBadge>
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(r.attributes).slice(0, 4).map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex items-center gap-1 text-[10px] bg-muted/60 px-1.5 py-0.5 rounded border font-mono"
                              >
                                <strong className="text-foreground">{k}:</strong> {v}
                              </span>
                            ))}
                            {Object.keys(r.attributes).length > 4 && (
                              <span className="text-[10px] text-muted-foreground font-mono self-center">
                                +{Object.keys(r.attributes).length - 4} more
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Sticky Bottom Upload & Queue Ingestion Bar */}
          <div className="sticky bottom-2 z-20 bg-card/95 backdrop-blur-md border border-border/80 rounded-xl p-3 shadow-lg space-y-2">
            {isImporting && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-semibold text-foreground">
                  <span>Streaming 2MB chunks to server...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground hidden sm:block">
                Ready to ingest <strong className="text-foreground">{file.name}</strong> ({(file.size / (1024 * 1024)).toFixed(1)} MB)
              </div>
              <div className="flex items-center gap-2 ml-auto w-full sm:w-auto justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleReset}
                  disabled={isImporting}
                  className="h-8 text-xs gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </Button>
                <Button
                  size="sm"
                  onClick={handleExecuteImport}
                  disabled={isImporting}
                  className="h-8 px-5 text-xs font-bold gap-2 rounded-md shadow-none cursor-pointer"
                >
                  {isImporting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Uploading {uploadProgress}%...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        Upload &amp; Queue Ingestion{" "}
                        {file ? `(${(file.size / (1024 * 1024)).toFixed(1)} MB)` : ""}
                      </span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
