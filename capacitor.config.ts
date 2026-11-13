import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.monotap.student',
  appName: 'Monotap',
  webDir: 'dist',
  android: {
    backgroundColor: '#f5f7f6',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#f5f7f6',
    contentInset: 'automatic',
  },
}

export default config
