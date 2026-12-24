import Foundation
import Capacitor
import UIKit
import UniformTypeIdentifiers

@objc(NexusFileProviderPlugin)
public class NexusFileProviderPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "NexusFileProviderPlugin"
    public let jsName = "DocumentPicker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickDocuments", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSharedExtensionInbox", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSharedExtensionItem", returnType: CAPPluginReturnPromise)
    ]

    private static let appGroupIdentifier = "group.app.nexusmedia.local"
    private var activeCall: CAPPluginCall?

    private func ensureSandboxInboxDirectory() throws -> URL {
        let appSupport = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        let inbox = appSupport.appendingPathComponent("NexusInbox", isDirectory: true)
        if !FileManager.default.fileExists(atPath: inbox.path) {
            try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
        }
        return inbox
    }

    @objc func pickDocuments(_ call: CAPPluginCall) {
        if activeCall != nil {
            call.reject("Já existe um seletor de documentos aberto.")
            return
        }
        let allowMultiple = call.getBool("allowMultiple") ?? true
        let requestedTypes: [UTType] = [.audio, .movie, .image, .pdf, .plainText, .folder]

        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("ViewController principal indisponível.")
                return
            }
            self.activeCall = call
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: requestedTypes, asCopy: false)
            picker.delegate = self
            picker.allowsMultipleSelection = allowMultiple
            presenter.present(picker, animated: true)
        }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        activeCall?.resolve(["urls": []])
        activeCall = nil
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let call = activeCall else { return }
        activeCall = nil

        var results: [[String: Any]] = []
        let inboxUrl: URL
        do {
            inboxUrl = try ensureSandboxInboxDirectory()
        } catch {
            call.reject("Falha ao preparar diretório sandbox: \(error.localizedDescription)")
            return
        }

        for url in urls {
            let scoped = url.startAccessingSecurityScopedResource()
            defer {
                if scoped { url.stopAccessingSecurityScopedResource() }
            }

            do {
                let bookmarkData = try url.bookmarkData(
                    options: .minimalBookmark,
                    includingResourceValuesForKeys: [.fileSizeKey, .contentTypeKey],
                    relativeTo: nil
                )
                let fileName = url.lastPathComponent
                let destUrl = inboxUrl.appendingPathComponent("\(UUID().uuidString)-\(fileName)")
                if FileManager.default.fileExists(atPath: destUrl.path) {
                    try FileManager.default.removeItem(at: destUrl)
                }
                try FileManager.default.copyItem(at: url, to: destUrl)

                let values = try destUrl.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
                let sizeBytes = values.fileSize ?? 0
                let mimeType = values.contentType?.preferredMIMEType ?? "application/octet-stream"

                results.append([
                    "bookmarkBase64": bookmarkData.base64EncodedString(),
                    "localPath": destUrl.path,
                    "fileName": fileName,
                    "mimeType": mimeType,
                    "sizeBytes": sizeBytes
                ])
            } catch {
                // Skip unreadable security-scoped file cleanly without crashing batch
                continue
            }
        }

        call.resolve(["urls": results])
    }

    @objc func getSharedExtensionInbox(_ call: CAPPluginCall) {
        guard let sharedRoot = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: NexusFileProviderPlugin.appGroupIdentifier
        ) else {
            call.resolve(["files": []])
            return
        }

        let inboxDir = sharedRoot.appendingPathComponent("SharedMediaInbox", isDirectory: true)
        guard FileManager.default.fileExists(atPath: inboxDir.path),
              let items = try? FileManager.default.contentsOfDirectory(
                at: inboxDir,
                includingPropertiesForKeys: [.fileSizeKey, .contentTypeKey],
                options: [.skipsHiddenFiles]
              )
        else {
            call.resolve(["files": []])
            return
        }

        var files: [[String: Any]] = []
        for fileUrl in items {
            let values = try? fileUrl.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
            files.append([
                "localPath": fileUrl.path,
                "fileName": fileUrl.lastPathComponent,
                "mimeType": values?.contentType?.preferredMIMEType ?? "application/octet-stream",
                "sizeBytes": values?.fileSize ?? 0
            ])
        }

        call.resolve(["files": files])
    }

    @objc func clearSharedExtensionItem(_ call: CAPPluginCall) {
        guard let localPath = call.getString("localPath"), !localPath.isEmpty,
              let sharedRoot = FileManager.default.containerURL(
                forSecurityApplicationGroupIdentifier: NexusFileProviderPlugin.appGroupIdentifier
              )
        else {
            call.resolve(["removed": false])
            return
        }

        let inboxDir = sharedRoot.appendingPathComponent("SharedMediaInbox", isDirectory: true).standardizedFileURL
        let targetUrl = URL(fileURLWithPath: localPath).standardizedFileURL
        guard targetUrl.path.hasPrefix(inboxDir.path + "/") else {
            call.reject("Caminho fora do container App Group.")
            return
        }

        do {
            if FileManager.default.fileExists(atPath: targetUrl.path) {
                try FileManager.default.removeItem(at: targetUrl)
            }
            call.resolve(["removed": true])
        } catch {
            call.resolve(["removed": false])
        }
    }
}
