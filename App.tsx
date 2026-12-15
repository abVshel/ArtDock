import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import './src/services/backgroundUpdateService';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { COLORS } from './src/theme/theme';

export default function App() {
  return (
    <SafeAreaProvider style={{ backgroundColor: COLORS.canvasLight }}>
      <StatusBar style="dark" />
      <DashboardScreen />
    </SafeAreaProvider>
  );
}
