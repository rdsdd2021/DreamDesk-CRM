"use client";

import React, { useState } from "react";
import type { FlowLinkedActions } from "@/types/flow";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Megaphone,
  MessageSquare,
  Plus,
  Tag,
  UserCheck,
  X,
} from "lucide-react";

export interface SimpleCampaignOpt {
  id: string;
  name: string;
}

export interface SimpleUserOpt {
  id: string;
  name: string;
  role?: string;
}

export interface SimpleTemplateOpt {
  name: string;
  label?: string;
}

interface LinkedActionsFieldsProps {
  actions: FlowLinkedActions;
  onChange: (next: FlowLinkedActions) => void;
  campaigns: SimpleCampaignOpt[];
  users: SimpleUserOpt[];
  templates: SimpleTemplateOpt[];
  /** When true, show "Inherit parent" & "Cancel parent" options for sub-outcomes */
  isSubOverride?: boolean;
  parentActions?: FlowLinkedActions;
}

export function LinkedActionsFields({
  actions,
  onChange,
  campaigns,
  users,
  templates,
  isSubOverride = false,
  parentActions,
}: LinkedActionsFieldsProps) {
  const [addTagDraft, setAddTagDraft] = useState("");
  const [removeTagDraft, setRemoveTagDraft] = useState("");

  const addTags = actions.add_tags || [];
  const removeTags = actions.remove_tags || [];

  const handleAddTag = () => {
    const val = addTagDraft.trim();
    if (!val || addTags.some((t) => t.toLowerCase() === val.toLowerCase())) {
      setAddTagDraft("");
      return;
    }
    onChange({ ...actions, add_tags: [...addTags, val] });
    setAddTagDraft("");
  };

  const handleAddRemoveTag = () => {
    const val = removeTagDraft.trim();
    if (!val || removeTags.some((t) => t.toLowerCase() === val.toLowerCase())) {
      setRemoveTagDraft("");
      return;
    }
    onChange({ ...actions, remove_tags: [...removeTags, val] });
    setRemoveTagDraft("");
  };

  const parentCampName = parentActions?.change_campaign_id
    ? campaigns.find((c) => c.id === parentActions.change_campaign_id)?.name
    : null;
  const parentUserName = parentActions?.assign_to_user_id
    ? users.find((u) => u.id === parentActions.assign_to_user_id)?.name
    : null;

  return (
    <div className="space-y-2.5">
      {/* Change Campaign */}
      <div className="space-y-1">
        <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
          <Megaphone className="w-3 h-3 text-indigo-500" />
          <span>Move to Campaign</span>
        </label>
        <select
          value={actions.change_campaign_id ?? ""}
          onChange={(e) =>
            onChange({
              ...actions,
              change_campaign_id: e.target.value || null,
            })
          }
          className="w-full h-7 rounded-md border border-border bg-card px-2 text-[11px]"
        >
          <option value="">
            {isSubOverride
              ? `Inherit${parentCampName ? ` (${parentCampName})` : " (None)"}`
              : "Don't change campaign"}
          </option>
          {isSubOverride && (
            <option value="__none__">Cancel parent campaign move</option>
          )}
          {campaigns.map((c) => (
            <option key={c.id} value={c.id}>
              → {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Assign to User */}
      <div className="space-y-1">
        <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
          <UserCheck className="w-3 h-3 text-sky-500" />
          <span>Assign / Handoff to User</span>
        </label>
        <select
          value={actions.assign_to_user_id ?? ""}
          onChange={(e) =>
            onChange({
              ...actions,
              assign_to_user_id: e.target.value || null,
            })
          }
          className="w-full h-7 rounded-md border border-border bg-card px-2 text-[11px]"
        >
          <option value="">
            {isSubOverride
              ? `Inherit${parentUserName ? ` (${parentUserName})` : " (None)"}`
              : "Keep current owner"}
          </option>
          {isSubOverride && (
            <option value="__none__">Cancel parent reassignment</option>
          )}
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.role ? ` (${u.role})` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* WhatsApp Template */}
      <div className="space-y-1">
        <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
          <MessageSquare className="w-3 h-3 text-emerald-500" />
          <span>WhatsApp Template</span>
        </label>
        {templates.length > 0 ? (
          <select
            value={actions.whatsapp_template_name ?? ""}
            onChange={(e) =>
              onChange({
                ...actions,
                whatsapp_template_name: e.target.value || null,
              })
            }
            className="w-full h-7 rounded-md border border-border bg-card px-2 text-[11px]"
          >
            <option value="">
              {isSubOverride ? "Inherit parent" : "No auto template"}
            </option>
            {isSubOverride && (
              <option value="__none__">Cancel parent template</option>
            )}
            {templates.map((t) => (
              <option key={t.name} value={t.name}>
                {t.label || t.name}
              </option>
            ))}
          </select>
        ) : (
          <Input
            value={actions.whatsapp_template_name ?? ""}
            onChange={(e) =>
              onChange({
                ...actions,
                whatsapp_template_name: e.target.value.trim() || null,
              })
            }
            placeholder="Template name (optional)..."
            className="h-7 text-[11px] bg-card"
          />
        )}
      </div>

      {/* Add / Remove Tags */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1">
          <Tag className="w-3 h-3 text-amber-500" />
          <span>Auto Tags</span>
        </label>
        {addTags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {addTags.map((t) => (
              <span
                key={`add-${t}`}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
              >
                + {t}
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...actions,
                      add_tags: addTags.filter((x) => x !== t),
                    })
                  }
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-1">
          <Input
            value={addTagDraft}
            onChange={(e) => setAddTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder="+ Add tag..."
            className="h-6 text-[11px] flex-1 bg-card"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 px-2 text-[10px]"
            onClick={handleAddTag}
          >
            <Plus className="w-3 h-3" />
          </Button>
        </div>

        {!isSubOverride && (
          <>
            {removeTags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {removeTags.map((t) => (
                  <span
                    key={`rm-${t}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30"
                  >
                    − {t}
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...actions,
                          remove_tags: removeTags.filter((x) => x !== t),
                        })
                      }
                      className="hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-1">
              <Input
                value={removeTagDraft}
                onChange={(e) => setRemoveTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddRemoveTag();
                  }
                }}
                placeholder="− Remove tag..."
                className="h-6 text-[11px] flex-1 bg-card"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-6 px-2 text-[10px]"
                onClick={handleAddRemoveTag}
              >
                <Plus className="w-3 h-3" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
