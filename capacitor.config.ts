import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.smartschool.followup',
  appName: 'سجل المتابعة الذكي',
  webDir: 'app',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false
  }
};

export default config;
