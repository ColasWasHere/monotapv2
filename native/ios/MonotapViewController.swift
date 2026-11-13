import Capacitor

class MonotapViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MonotapNativePlugin())
    }
}
