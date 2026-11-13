import { Download, Smartphone, Globe, Apple } from 'lucide-react';
import Modal from './Modal';

export default function InstallDialog({ onClose, install, apkReady }: { onClose(): void; install?: () => Promise<void>; apkReady: boolean }) {
  return <Modal title="Take Monotap with you" onClose={onClose}>
    <p className="muted modal-intro">Keep your trusted person a tap away from your home screen.</p>
    <div className="install-option"><Globe /><div><h3>Install the web app</h3><p>Works on Android, iPhone, tablets, and computers.</p>{install ? <button className="button primary" onClick={install}><Download size={17} /> Install Monotap</button> : <p className="field-hint">Android / Chrome: browser menu → Install app.<br />iPhone / Safari: Share → Add to Home Screen.</p>}</div></div>
    <div className="install-option"><Smartphone /><div><h3>Android app</h3><p>{apkReady ? 'Download the Android test build. Your phone will ask you to allow installation.' : 'The Android package is being prepared. Use the web app now.'}</p>{apkReady && <a className="button secondary" href="/downloads/monotap-android.apk" download><Download size={17} /> Download APK</a>}</div></div>
    <div className="install-option"><Apple /><div><h3>iPhone</h3><p>Use the home-screen web app today. Native iOS distribution requires an Apple-signed build.</p></div></div>
    <p className="field-hint">Contacts are separate in each app, browser, and device. Calls need a phone connection and a dialer.</p>
  </Modal>;
}
