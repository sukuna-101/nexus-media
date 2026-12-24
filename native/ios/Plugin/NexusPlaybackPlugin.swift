import Foundation
import AVFoundation
import MediaPlayer
import Capacitor

/**
 * Configures iOS AVAudioSession for uninterrupted background playback
 * (music and video-as-audio), updates Lock Screen / Control Center
 * Now Playing metadata, and persists widget state in the shared App Group.
 */
@objc(NexusPlaybackPlugin)
public class NexusPlaybackPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NexusPlaybackPlugin"
    public let jsName = "NexusPlayback"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "updatePlaybackState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "refreshWidgets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isIgnoringBatteryOptimizations", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBatteryOptimizationExemption", returnType: CAPPluginReturnPromise)
    ]

    private static let appGroupIdentifier = "group.app.nexusmedia.local"

    public override func load() {
        super.load()
        configureAudioSession()
    }

    private func configureAudioSession() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.allowAirPlay, .allowBluetoothA2DP])
            try session.setActive(true)
        } catch {
            // Do not crash WebView if audio session is temporarily busy
        }
    }

    @objc func updatePlaybackState(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? "NEXUS MEDIA"
        let artist = call.getString("artist") ?? ""
        let album = call.getString("album") ?? ""
        let isPlaying = call.getBool("isPlaying") ?? false
        let positionSec = call.getDouble("positionSec") ?? 0
        let durationSec = call.getDouble("durationSec") ?? 0

        if isPlaying {
            configureAudioSession()
        }

        // Persist latest state for optional WidgetKit extension
        let defaults = UserDefaults(suiteName: Self.appGroupIdentifier) ?? UserDefaults.standard
        defaults.set(title, forKey: "nexus_widget_title")
        defaults.set(artist, forKey: "nexus_widget_artist")
        defaults.set(isPlaying, forKey: "nexus_widget_is_playing")
        defaults.set(positionSec, forKey: "nexus_widget_position")
        defaults.set(durationSec, forKey: "nexus_widget_duration")

        // Update iOS Lock Screen / Control Center Now Playing card
        DispatchQueue.main.async {
            var info: [String: Any] = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
            info[MPMediaItemPropertyTitle] = title
            info[MPMediaItemPropertyArtist] = artist
            if !album.isEmpty {
                info[MPMediaItemPropertyAlbumTitle] = album
            }
            if durationSec > 0 {
                info[MPMediaItemPropertyPlaybackDuration] = durationSec
            }
            info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = max(0, positionSec)
            info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? 1.0 : 0.0
            MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        }

        call.resolve()
    }

    @objc func refreshWidgets(_ call: CAPPluginCall) {
        call.resolve()
    }

    // iOS manages background audio via UIBackgroundModes ("audio"); no battery exemption prompt exists.
    @objc func isIgnoringBatteryOptimizations(_ call: CAPPluginCall) {
        call.resolve(["ignoring": true])
    }

    @objc func requestBatteryOptimizationExemption(_ call: CAPPluginCall) {
        call.resolve(["requested": false, "alreadyIgnoring": true])
    }
}
