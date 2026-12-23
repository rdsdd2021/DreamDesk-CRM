import React from "react";
import { NavigationContainer, createNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useTheme } from "../context/ThemeContext";
import { WebAppShellScreen } from "../screens/WebAppShellScreen";
import { CallSyncSetupScreen } from "../screens/CallSyncSetupScreen";

export type RootStackParamList = {
  WebAppShell: undefined;
  CallSyncSetup:
    | {
        initialStep?: "permissions" | "sim" | "recording" | "overlay" | "battery" | "server";
        fromLogin?: boolean;
      }
    | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

export function RootNavigator() {
  const { colors } = useTheme();

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="WebAppShell"
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.card,
          },
          headerTintColor: colors.textPrimary,
          headerTitleStyle: {
            color: colors.textPrimary,
            fontSize: 18,
            fontWeight: "700",
          },
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen
          name="WebAppShell"
          component={WebAppShellScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="CallSyncSetup"
          component={CallSyncSetupScreen}
          options={{
            presentation: "modal",
            headerShown: false,
          }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
