import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'app.monotap.student',
  appName: 'Monotap',
  webDir: 'dist',
  android: {
    backgroundColor: '#ffffff',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#ffffff',
    contentInset: 'automatic',
  },
}

export default config
