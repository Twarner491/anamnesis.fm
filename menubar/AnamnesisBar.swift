// anamnesis.fm in the Mac menu bar: a radio icon in the top bar. Click it and the radio itself
// appears in the top-right corner (just the radio, no window frame), laid out exactly as in a
// full-width browser. Click anywhere else and it tucks away; the radio keeps playing.
//
// Built by "Build menu bar app.command" (next to this file). Which radio it shows (main or the
// test copy) is set by the launchers with `defaults write fm.anamnesis.menubar url …`.
//
// It also keeps that radio running: it opens when you log in, starts the radio in the background
// (the same launcher, without a Terminal window) and starts it again if it ever stops.
// Right-click the icon and untick "Keep the radio running" to turn that off.
//
// Full screen: right-click the icon and choose "Full Screen", or press ⌘F with the radio open. The
// radio sits in the middle of a black screen, and the display is kept awake; Escape puts it back under the icon.

import Cocoa
import WebKit
import ServiceManagement
import IOKit.pwr_mgt

let settings = UserDefaults.standard
let fallbackURL = "http://localhost:4321"

/// The page lays itself out for this width or wider as it does in a full-width browser
/// (its narrow, phone-style layout starts below 600 pixels).
let pageWidth: CGFloat = 680
/// Tall enough for the whole radio; only the radio itself is shown.
let pageHeight: CGFloat = 900
/// Room around the radio for its edge lines.
let edge: CGFloat = 2
/// Gap between the menu bar and the radio, and from the screen's right edge.
let gap: CGFloat = 6

/// A frameless window that can still take clicks and typing.
final class RadioWindow: NSPanel {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { true }
}

/// Lays the page out at full width and pins it so the radio sits at the window's top-left.
final class PageHolder: NSView {
  override var isFlipped: Bool { true }
}

/// Keeps the radio itself (the site and its API) running in the background, and restarts it if it stops.
/// It runs the folder's own "Start ….command" launcher in background mode; output goes to .logs/background.log.
final class RadioRunner {
  private var process: Process?
  private var folder: String?
  private var stopping = false
  private var restartTimer: Timer?

  /// The project folder of the radio at this address: the test copy for :4322, otherwise the main radio.
  static func folder(for address: String) -> String? {
    guard let root = settings.string(forKey: "project") else { return nil }
    return address.contains(":4322") ? root + "/experiments/new-sources" : root
  }

  private static func launcher(in folder: String) -> String? {
    let names = (try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? []
    guard let name = names.filter({ $0.hasPrefix("Start ") && $0.hasSuffix(".command") }).sorted().first else { return nil }
    return folder + "/" + name
  }

  /// Run the radio in this folder (nil: run none).
  func run(_ folder: String?) {
    if folder == self.folder, process?.isRunning == true { return }
    stop()
    self.folder = folder
    stopping = false
    start()
  }

  private func start() {
    restartTimer?.invalidate()
    guard !stopping, let folder = folder, let launcher = RadioRunner.launcher(in: folder) else { return }
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/bin/bash")
    process.arguments = [launcher]
    process.currentDirectoryURL = URL(fileURLWithPath: folder)
    var environment = ProcessInfo.processInfo.environment
    environment["RADIO_BACKGROUND"] = "1"
    if let path = settings.string(forKey: "path") { environment["PATH"] = path } // where node lives
    process.environment = environment
    let logs = folder + "/.logs"
    try? FileManager.default.createDirectory(atPath: logs, withIntermediateDirectories: true)
    let log = logs + "/background.log"
    if !FileManager.default.fileExists(atPath: log) { FileManager.default.createFile(atPath: log, contents: nil) }
    if let handle = FileHandle(forWritingAtPath: log) {
      _ = handle.seekToEndOfFile()
      process.standardOutput = handle
      process.standardError = handle
    }
    process.standardInput = FileHandle.nullDevice
    process.terminationHandler = { [weak self] ended in
      DispatchQueue.main.async {
        guard let self = self, self.process === ended else { return }
        self.process = nil
        self.scheduleRestart()
      }
    }
    do {
      try process.run()
      self.process = process
    } catch {
      scheduleRestart()
    }
  }

  private func scheduleRestart() {
    guard !stopping else { return }
    restartTimer?.invalidate()
    restartTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: false) { [weak self] _ in self?.start() }
  }

  /// Stop the radio (the launcher shuts its servers down as it exits).
  func stop(wait: Bool = false) {
    stopping = true
    restartTimer?.invalidate()
    guard let process = process else { return }
    self.process = nil
    if process.isRunning { process.terminate() }
    if wait {
      let deadline = Date().addingTimeInterval(5)
      while process.isRunning && Date() < deadline { usleep(100_000) }
    }
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
  private var statusItem: NSStatusItem!
  private var window: RadioWindow!
  private var webView: WKWebView!
  private var loadedURL: String?
  private var radioSize = NSSize(width: 520, height: 560)
  private var outsideClicks: Any?
  private var titleObservation: NSKeyValueObservation?
  private let runner = RadioRunner()
  private var retryTimer: Timer?
  /// The black screen behind the radio in full screen.
  private var backdrop: NSWindow?
  private(set) var fullScreen = false {
    didSet { keepDisplayAwake(fullScreen) }
  }
  /// Held while in full screen, so the display doesn't dim or sleep.
  private var awakeAssertion: IOPMAssertionID = 0

  private func keepDisplayAwake(_ on: Bool) {
    if on, awakeAssertion == 0 {
      var id: IOPMAssertionID = 0
      let made = IOPMAssertionCreateWithName(kIOPMAssertionTypePreventUserIdleDisplaySleep as CFString,
                                             IOPMAssertionLevel(kIOPMAssertionLevelOn),
                                             "anamnesis.fm is playing full screen" as CFString, &id)
      if made == kIOReturnSuccess { awakeAssertion = id }
    } else if !on, awakeAssertion != 0 {
      IOPMAssertionRelease(awakeAssertion)
      awakeAssertion = 0
    }
  }
  /// On unless turned off from the right-click menu.
  private var keepRunning: Bool { settings.object(forKey: "keepRunning") as? Bool ?? true }

  func applicationDidFinishLaunching(_ notification: Notification) {
    // The page shows only the radio: no page background, no margins, radio at the top-left.
    // It reports the radio's size so the window always fits it exactly.
    let css = """
      html, body { background: transparent !important; overflow: hidden !important; }
      body { display: block !important; padding: \(edge)px !important; min-height: 0 !important; height: auto !important; }
      main { display: block !important; min-height: 0 !important; padding: 0 !important; margin: 0 !important; }
      .radio-cabinet { margin: 0 !important; box-shadow: 0 0 0 1px #0a0a0a, 0 0 0 2px #3a3a3a !important; }
      astro-dev-toolbar { display: none !important; }
      """
    let script = """
      (() => {
        const style = document.createElement('style');
        style.textContent = \(jsString(css));
        document.documentElement.appendChild(style);
        let last = '';
        const report = () => {
          const cabinet = document.querySelector('.radio-cabinet');
          if (!cabinet) return;
          const r = cabinet.getBoundingClientRect();
          const size = Math.ceil(r.width) + 'x' + Math.ceil(r.height);
          if (size === last) return;
          last = size;
          window.webkit.messageHandlers.radioSize.postMessage({width: r.width, height: r.height});
        };
        // Only the radio is shown, pinned at the top-left: if the page ever scrolls (e.g. to bring a
        // clicked row into view) it would slide out of sight, so it's held in place.
        window.addEventListener('scroll', () => { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); });
        new ResizeObserver(report).observe(document.documentElement);
        new MutationObserver(report).observe(document.documentElement, {childList: true, subtree: true});
        report();
      })();
      """
    let controller = WKUserContentController()
    controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    controller.add(self, name: "radioSize")

    // The page and its audio live here for as long as the app runs, so hiding the radio
    // never stops it playing.
    let config = WKWebViewConfiguration()
    config.userContentController = controller
    config.mediaTypesRequiringUserActionForPlayback = []
    config.allowsAirPlayForMediaPlayback = true
    config.websiteDataStore = .default() // keeps dials, favourites and what's been heard
    webView = WKWebView(frame: NSRect(x: 0, y: 0, width: pageWidth, height: pageHeight), configuration: config)
    webView.uiDelegate = self
    webView.navigationDelegate = self
    webView.setValue(false, forKey: "drawsBackground") // see-through around the radio

    let holder = PageHolder(frame: NSRect(origin: .zero, size: radioSize))
    holder.wantsLayer = true
    holder.layer?.masksToBounds = true // show the radio only; the rest of the page is clipped
    holder.addSubview(webView)

    window = RadioWindow(contentRect: NSRect(origin: .zero, size: windowSize),
                         styleMask: [.borderless, .nonactivatingPanel],
                         backing: .buffered, defer: false)
    window.contentView = holder
    window.isOpaque = false
    window.backgroundColor = .clear
    window.hasShadow = false // no halo round the radio (macOS's window shadow and rim showed as a glow)
    window.level = .popUpMenu
    window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .transient]
    window.isReleasedWhenClosed = false
    window.hidesOnDeactivate = false

    statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
    if let button = statusItem.button {
      button.image = NSImage(systemSymbolName: "radio", accessibilityDescription: "anamnesis.fm")
      button.image?.isTemplate = true
      button.toolTip = "anamnesis.fm"
      button.action = #selector(clicked(_:))
      button.target = self
      button.sendAction(on: [.leftMouseUp, .rightMouseUp])
    }

    // What's on shows when you hover over the icon (the page title is "Station - Broadcast - …").
    titleObservation = webView.observe(\.title, options: [.new]) { [weak self] view, _ in
      let title = view.title ?? ""
      self?.statusItem.button?.toolTip = title.isEmpty ? "anamnesis.fm" : title
    }

    openAtLogin(keepRunning)
    sync()
  }

  /// Start (or switch to) the chosen radio in the background, and show it.
  private func sync() {
    runner.run(keepRunning ? RadioRunner.folder(for: radioURL) : nil)
    loadIfChanged()
  }

  // Opening the app again (e.g. from a launcher) picks up a newly chosen radio and shows it.
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    sync()
    show()
    return false
  }

  func applicationWillTerminate(_ notification: Notification) {
    runner.stop(wait: true)
  }

  private func openAtLogin(_ on: Bool) {
    if #available(macOS 13.0, *) {
      let service = SMAppService.mainApp
      if on && service.status != .enabled { try? service.register() }
      if !on && service.status == .enabled { try? service.unregister() }
    }
  }

  // The radio may not be up yet (just after logging in, or while it restarts):
  // keep trying until it answers, rather than staying blank.
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    retrySoon(error)
  }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    retrySoon(error)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    retrySoon(nil)
  }
  private func retrySoon(_ error: Error?) {
    if let error = error as NSError?, error.code == NSURLErrorCancelled { return }
    retryTimer?.invalidate()
    retryTimer = Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in
      guard let self = self, let url = URL(string: self.radioURL) else { return }
      self.loadedURL = self.radioURL
      self.webView.load(URLRequest(url: url))
    }
  }

  private var windowSize: NSSize {
    NSSize(width: radioSize.width + edge * 2, height: radioSize.height + edge * 2)
  }

  /// The radio's address, as set by the launcher (the test copy or the main radio).
  private var radioURL: String { settings.string(forKey: "url") ?? fallbackURL }

  /// Load the radio, or switch to the other one if the launcher changed the address.
  private func loadIfChanged() {
    let address = radioURL
    guard address != loadedURL, let url = URL(string: address) else { return }
    loadedURL = address
    webView.load(URLRequest(url: url))
  }

  // The page reports the radio's size whenever it changes.
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any],
          let width = body["width"] as? Double, let height = body["height"] as? Double,
          width > 100, height > 100 else { return }
    radioSize = NSSize(width: ceil(width), height: ceil(height))
    window.setContentSize(windowSize)
    window.contentView?.frame = NSRect(origin: .zero, size: windowSize)
    if window.isVisible { place() }
    if fullScreen, let backdrop = backdrop { window.order(.above, relativeTo: backdrop.windowNumber) }
  }

  /// Just under the menu bar icon, kept on screen, at the top-right (or in the middle, in full screen).
  private func place() {
    if fullScreen, let screen = backdrop?.screen ?? NSScreen.main {
      let size = windowSize
      let frame = screen.frame
      window.setFrame(NSRect(x: (frame.midX - size.width / 2).rounded(), y: (frame.midY - size.height / 2).rounded(),
                             width: size.width, height: size.height), display: true)
      return
    }
    guard let button = statusItem.button, let buttonWindow = button.window,
          let screen = buttonWindow.screen ?? NSScreen.main else { return }
    let icon = buttonWindow.convertToScreen(button.convert(button.bounds, to: nil))
    let visible = screen.visibleFrame
    let size = windowSize
    var x = icon.maxX - size.width
    x = min(x, visible.maxX - size.width - gap)
    x = max(x, visible.minX + gap)
    let y = visible.maxY - size.height - gap
    window.setFrame(NSRect(x: x, y: y, width: size.width, height: size.height), display: true)
  }

  @objc private func clicked(_ sender: NSStatusBarButton) {
    if NSApp.currentEvent?.type == .rightMouseUp {
      showMenu()
    } else if window.isVisible {
      hide()
    } else {
      show()
    }
  }

  private func show() {
    sync()
    place()
    NSApp.activate(ignoringOtherApps: true) // so the dials and keys respond straight away
    window.makeKeyAndOrderFront(nil)
    // A click anywhere outside the radio tucks it away (the radio keeps playing).
    if let monitor = outsideClicks { NSEvent.removeMonitor(monitor) }
    outsideClicks = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
      self?.hide()
    }
  }

  private func hide() {
    if fullScreen {
      fullScreen = false
      backdrop?.orderOut(nil)
    }
    window.orderOut(nil)
    if let monitor = outsideClicks { NSEvent.removeMonitor(monitor) }
    outsideClicks = nil
  }

  /// The radio in the middle of a black screen covering the whole display (menu bar and Dock too).
  @objc func enterFullScreen() {
    guard !fullScreen else { return }
    let screen = statusItem.button?.window?.screen ?? NSScreen.main ?? NSScreen.screens[0]
    if let monitor = outsideClicks { NSEvent.removeMonitor(monitor) }
    outsideClicks = nil
    if backdrop == nil {
      let black = NSWindow(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
      black.backgroundColor = .black
      black.isOpaque = true
      black.hasShadow = false
      // Always just below the radio, so clicking anywhere can never bring the black in front of it
      black.level = NSWindow.Level(rawValue: NSWindow.Level.popUpMenu.rawValue - 1)
      black.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
      black.isReleasedWhenClosed = false
      backdrop = black
    }
    guard let backdrop = backdrop else { return }
    backdrop.setFrame(screen.frame, display: true)
    fullScreen = true
    backdrop.orderFrontRegardless()
    place()
    NSApp.activate(ignoringOtherApps: true)
    window.makeKeyAndOrderFront(nil)
    window.order(.above, relativeTo: backdrop.windowNumber)
  }

  /// Back to its usual place under the icon, still playing: only the power key or quitting stops it.
  /// (Nothing is reloaded or restarted here, so the radio carries on exactly as it was.)
  func exitFullScreen() {
    guard fullScreen else { return }
    fullScreen = false
    backdrop?.orderOut(nil)
    place()
    window.makeKeyAndOrderFront(nil)
    if let monitor = outsideClicks { NSEvent.removeMonitor(monitor) }
    outsideClicks = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
      self?.hide()
    }
  }

  @objc func toggleFullScreen() {
    if fullScreen { exitFullScreen() } else { enterFullScreen() }
  }

  /// Escape: out of full screen, or tuck the radio away.
  func escape() {
    if fullScreen { exitFullScreen() } else { hide() }
  }

  private func showMenu() {
    hide()
    let menu = NSMenu()
    let main = NSMenuItem(title: "Main radio (4321)", action: #selector(useMain), keyEquivalent: "")
    let test = NSMenuItem(title: "Test copy (4322)", action: #selector(useTest), keyEquivalent: "")
    main.state = radioURL.contains(":4321") ? .on : .off
    test.state = radioURL.contains(":4322") ? .on : .off
    menu.addItem(main)
    menu.addItem(test)
    menu.addItem(.separator())
    let keep = NSMenuItem(title: "Keep the radio running", action: #selector(toggleKeepRunning), keyEquivalent: "")
    keep.state = keepRunning ? .on : .off
    menu.addItem(keep)
    menu.addItem(NSMenuItem(title: "Full Screen", action: #selector(enterFullScreen), keyEquivalent: "f"))
    menu.addItem(NSMenuItem(title: "Reload", action: #selector(reload), keyEquivalent: "r"))
    menu.addItem(NSMenuItem(title: "Open in Browser", action: #selector(openInBrowser), keyEquivalent: "o"))
    menu.addItem(.separator())
    menu.addItem(NSMenuItem(title: "Quit anamnesis.fm", action: #selector(quit), keyEquivalent: "q"))
    for item in menu.items { item.target = self }
    statusItem.menu = menu
    statusItem.button?.performClick(nil)
    statusItem.menu = nil // left-click goes back to showing the radio
  }

  @objc private func useMain() { switchTo("http://localhost:4321") }
  @objc private func useTest() { switchTo("http://localhost:4322") }
  private func switchTo(_ address: String) {
    settings.set(address, forKey: "url")
    sync()
  }
  @objc private func toggleKeepRunning() {
    settings.set(!keepRunning, forKey: "keepRunning")
    openAtLogin(keepRunning)
    sync()
  }
  @objc private func reload() { webView.reload() }
  @objc private func openInBrowser() {
    if let url = URL(string: radioURL) { NSWorkspace.shared.open(url) }
  }
  @objc private func quit() { NSApp.terminate(nil) }

  // Links that open a new window (e.g. archive.org pages) go to the browser instead.
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = navigationAction.request.url { NSWorkspace.shared.open(url) }
    return nil
  }
}

/// A Swift string as a JavaScript string literal.
func jsString(_ text: String) -> String {
  let data = try! JSONSerialization.data(withJSONObject: [text])
  let array = String(data: data, encoding: .utf8)!
  return String(array.dropFirst().dropLast())
}

// Escape leaves full screen, or tucks the radio away; ⌘F goes full screen and back.
final class Application: NSApplication {
  override func sendEvent(_ event: NSEvent) {
    if event.type == .keyDown, keyWindow is RadioWindow, let radio = delegate as? AppDelegate {
      if event.keyCode == 53 {
        radio.escape()
        return
      }
      let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
      if event.charactersIgnoringModifiers?.lowercased() == "f", flags.contains(.command), !flags.contains(.option), !flags.contains(.shift) {
        radio.toggleFullScreen()
        return
      }
    }
    super.sendEvent(event)
  }
}

let app = Application.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // menu bar only: no Dock icon

// Closed from outside (e.g. by a rebuild): quit properly, so the background radio stops too.
signal(SIGTERM, SIG_IGN)
let terminationSignal = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
terminationSignal.setEventHandler { NSApp.terminate(nil) }
terminationSignal.resume()
app.run()
