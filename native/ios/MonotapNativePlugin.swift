import Capacitor
import Contacts
import ContactsUI
import Security
import UIKit

@objc(MonotapNativePlugin)
public class MonotapNativePlugin: CAPPlugin, CAPBridgedPlugin, CNContactPickerDelegate {
    public let identifier = "MonotapNativePlugin"
    public let jsName = "MonotapNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickContact", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openDialer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSession", returnType: CAPPluginReturnPromise),
    ]
    private var contactCall: CAPPluginCall?
    private let sessionQueue = DispatchQueue(label: "app.monotap.student.session")

    private func sessionQuery() -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: (Bundle.main.bundleIdentifier ?? "app.monotap.student") + ".auth",
            kSecAttrAccount as String: "session-token",
            kSecAttrSynchronizable as String: false,
        ]
    }

    @objc func setSession(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty, token.utf8.count <= 4096 else {
            call.reject("The session token is invalid. Please sign in again.")
            return
        }
        sessionQueue.async {
            let query = self.sessionQuery()
            let attributes: [String: Any] = [
                kSecValueData as String: Data(token.utf8),
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            ]
            var status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
            if status == errSecItemNotFound {
                status = SecItemAdd(query.merging(attributes) { _, new in new } as CFDictionary, nil)
            }
            if status == errSecSuccess { call.resolve() }
            else { call.reject("Could not save your session securely. Unlock your device and try again.") }
        }
    }

    @objc func getSession(_ call: CAPPluginCall) {
        sessionQueue.async {
            var query = self.sessionQuery()
            query[kSecReturnData as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            var result: CFTypeRef?
            let status = SecItemCopyMatching(query as CFDictionary, &result)
            if status == errSecItemNotFound {
                call.resolve(["token": NSNull()])
            } else if status == errSecSuccess,
                      let data = result as? Data,
                      let token = String(data: data, encoding: .utf8),
                      !token.isEmpty, data.count <= 4096 {
                call.resolve(["token": token])
            } else if status == errSecSuccess {
                let removed = SecItemDelete(self.sessionQuery() as CFDictionary)
                if removed == errSecSuccess || removed == errSecItemNotFound {
                    call.resolve(["token": NSNull()])
                } else {
                    call.reject("Could not read your saved session. Unlock your device and try again.")
                }
            } else {
                call.reject("Could not read your saved session. Unlock your device and try again.")
            }
        }
    }

    @objc func clearSession(_ call: CAPPluginCall) {
        sessionQueue.async {
            let status = SecItemDelete(self.sessionQuery() as CFDictionary)
            if status == errSecSuccess || status == errSecItemNotFound { call.resolve() }
            else { call.reject("Could not remove your saved session. Unlock your device and try again.") }
        }
    }

    @objc func pickContact(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let viewController = self.bridge?.viewController else {
                call.reject("Could not open the contact picker.")
                return
            }
            guard self.contactCall == nil else {
                call.reject("A contact picker is already open.")
                return
            }
            self.contactCall = call
            let picker = CNContactPickerViewController()
            picker.delegate = self
            picker.displayedPropertyKeys = [CNContactPhoneNumbersKey]
            picker.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
            picker.predicateForSelectionOfContact = NSPredicate(value: false)
            picker.predicateForSelectionOfProperty = NSPredicate(format: "key == %@", CNContactPhoneNumbersKey)
            viewController.present(picker, animated: true)
        }
    }

    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        guard let call = contactCall else { return }
        contactCall = nil
        guard let phone = contactProperty.value as? CNPhoneNumber else {
            call.reject("The selected contact has no phone number.")
            return
        }
        let formattedName = CNContactFormatter.string(from: contactProperty.contact, style: .fullName) ?? "Trusted contact"
        call.resolve(["name": String(formattedName.prefix(100)), "number": String(phone.stringValue.prefix(40))])
    }

    public func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
        contactCall?.resolve(["cancelled": true, "name": "", "number": ""])
        contactCall = nil
    }

    @objc func openDialer(_ call: CAPPluginCall) {
        let input = call.getString("number") ?? ""
        let number = input.replacingOccurrences(of: "[\\s().-]", with: "", options: .regularExpression)
        guard number.range(of: "^\\+?[0-9]{3,15}$", options: .regularExpression) != nil,
              let url = URL(string: "tel:\(number)") else {
            call.reject("Enter a valid phone number before calling.")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() }
                else { call.reject("This device cannot place phone calls.") }
            }
        }
    }
}
