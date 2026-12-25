// Modular trio: a window around the pages in Resources/web, with the menus a Mac app should have.
import Cocoa
import WebKit

final class SynthView: WKWebView {
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        menu.items.removeAll { $0.identifier?.rawValue == "WKMenuItemIdentifierReload" }
        super.willOpenMenu(menu, with: event)
    }
}

final class SynthWindow: NSWindow {
    override func keyDown(with event: NSEvent) {}   // keys the page does not use: stay silent instead of beeping
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: SynthWindow!, web: SynthView!
    let folder = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true)

    func applicationDidFinishLaunching(_ note: Notification) {
        NSApp.mainMenu = menus()
        let conf = WKWebViewConfiguration()
        conf.mediaTypesRequiringUserActionForPlayback = []
        #if TEST
        conf.websiteDataStore = .nonPersistent()
        #endif
        web = SynthView(frame: .zero, configuration: conf)
        web.navigationDelegate = self
        web.underPageBackgroundColor = .windowBackgroundColor
        let screen = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1280, height: 860)
        window = SynthWindow(contentRect: NSRect(x: 0, y: 0, width: min(1360, screen.width * 0.92), height: min(1120, screen.height * 0.94)),
                             styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Modular trio"
        window.titleVisibility = .hidden
        window.minSize = NSSize(width: 520, height: 420)
        window.collectionBehavior = .fullScreenPrimary
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("synth")
        #if TEST
        window.ignoresMouseEvents = true
        window.orderBack(nil)                        // tests must not take the keyboard from whoever is using the Mac
        #else
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        #endif
        web.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo: folder)
        #if !TEST
        NSApp.activate(ignoringOtherApps: true)
        #endif
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    // Save the desk before leaving.
    func applicationShouldTerminate(_ app: NSApplication) -> NSApplication.TerminateReply {
        #if TEST
        print("asked to quit"); fflush(stdout)
        #endif
        var answered = false
        let go = { if !answered { answered = true; app.reply(toApplicationShouldTerminate: true) } }
        web.evaluateJavaScript("window.modular && modular.flush(); 0") { _, _ in DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: go) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: go)
        return .terminateLater
    }

    // Only the app's own pages load here; a file dropped on the window does not replace the synth.
    func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let mine = url?.isFileURL == true && url!.standardizedFileURL.path.hasPrefix(folder.standardizedFileURL.path)
        decisionHandler(mine || url?.scheme == "about" || url?.scheme == "blob" ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { view.reload() }

    /* ---------- menus ---------- */
    func menus() -> NSMenu {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
            let m = NSMenu(title: title), i = NSMenuItem(); items.forEach(m.addItem); i.submenu = m; bar.addItem(i); return m
        }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = mods; return i
        }
        func js(_ title: String, _ code: String, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = item(title, #selector(run(_:)), key, mods); i.target = self; i.representedObject = code; return i
        }
        let name = "Modular trio", text = "/^INPUT$/.test(document.activeElement?.tagName)"
        _ = menu(name, [item("About \(name)", #selector(about)), .separator(), item("Hide \(name)", #selector(NSApplication.hide(_:)), "h"),
            item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), item("Show All", #selector(NSApplication.unhideAllApplications(_:))),
            .separator(), item("Quit \(name)", #selector(NSApplication.terminate(_:)), "q")])
        _ = menu("File", [js("Save Patch…", "modular.save()", "s"), .separator(), item("Close", #selector(NSWindow.performClose(_:)), "w")])
        _ = menu("Edit", [js("Undo", "\(text) ? document.execCommand('undo') : modular.undo()", "z"), js("Redo", "\(text) ? document.execCommand('redo') : modular.redo()", "z", [.command, .shift]), .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
        _ = menu("Synth", [js("Power On or Off", "modular.power()", "p")])
        _ = menu("View", [js("All Three", "modular.show('all')", "0"), js("16 Keyboard", "modular.show('16')", "1"), js("170", "modular.show('170')", "2"), js("400", "modular.show('400')", "3"), .separator(),
            js("Fit to Window or Full Size", "modular.fit()", "f", [.command, .shift]), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        NSApp.windowsMenu = menu("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Zoom", #selector(NSWindow.performZoom(_:)))])
        NSApp.helpMenu = menu("Help", [js("How to Play", "modular.help()", "?")])
        return bar
    }
    @objc func run(_ sender: NSMenuItem) { web.evaluateJavaScript("if (!document.querySelector('dialog[open]') || \(sender.menu?.title == "Edit")) { \(sender.representedObject as! String) }; 0") }
    @objc func about() {
        NSApp.orderFrontStandardAboutPanel(options: [.credits: NSAttributedString(string: "An unofficial software recreation made for fun. Not made by, or connected with, Teenage Engineering.",
            attributes: [.font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.secondaryLabelColor])])
    }

    #if TEST
    // Build with -D TEST to run a script against the page: prints its result, saves a picture, quits.
    func webView(_ view: WKWebView, didFinish nav: WKNavigation!) {
        let env = ProcessInfo.processInfo.environment
        guard let code = env["TEST_JS"] else { return }
        if env["TEST_HIDE"] != nil { NSApp.hide(nil) }
        view.callAsyncJavaScript(code, arguments: [:], in: nil, in: .page) { r in
            switch r { case .success(let v): print("RESULT", v); case .failure(let e): print("ERROR", (e as NSError).userInfo) }
            if let pick = env["TEST_PICK"] { self.pick(pick) { self.finish(view, env) } } else { self.finish(view, env) }
        }
    }
    // Clicks the patch menu like a mouse would, chooses the named patch from the menu that opens, and prints what the page says.
    func pick(_ name: String, then done: @escaping () -> Void) {
        var token: NSObjectProtocol?
        token = NotificationCenter.default.addObserver(forName: NSMenu.didBeginTrackingNotification, object: nil, queue: nil) { n in
            NotificationCenter.default.removeObserver(token!)
            let menu = n.object as! NSMenu
            print("menu opened with", menu.numberOfItems, "items")
            RunLoop.main.add(Timer(timeInterval: 0.4, repeats: false) { _ in
                let i = menu.items.firstIndex { $0.title.trimmingCharacters(in: .whitespaces) == name } ?? 0
                menu.performActionForItem(at: i); menu.cancelTracking()
            }, forMode: .common)
        }
        web.evaluateJavaScript("(r => [r.x + r.width / 2, r.y + r.height / 2])(document.getElementById('patches').getBoundingClientRect())") { v, _ in
            let p = v as! [Double], at = self.web.convert(NSPoint(x: p[0], y: self.web.isFlipped ? p[1] : self.web.bounds.height - p[1]), to: nil)
            func event(_ t: NSEvent.EventType) -> NSEvent { NSEvent.mouseEvent(with: t, location: at, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: self.window.windowNumber, context: nil, eventNumber: 1, clickCount: 1, pressure: 1)! }
            self.web.mouseDown(with: event(.leftMouseDown)); self.web.mouseUp(with: event(.leftMouseUp))
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                self.web.evaluateJavaScript("document.getElementById('patches').selectedOptions[0].text + ' | ' + document.getElementById('say').textContent") { v, _ in print("AFTER PICK", v ?? "nothing"); done() }
            }
        }
    }
    func finish(_ view: WKWebView, _ env: [String: String]) {
        do {
            view.takeSnapshot(with: nil) { img, _ in
                if let p = env["TEST_PNG"], let t = img?.tiffRepresentation, let b = NSBitmapImageRep(data: t) { try? b.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: p)) }
                fflush(stdout); exit(0)
            }
        }
    }
    #endif
}

let app = NSApplication.shared, delegate = App()
#if TEST
app.setActivationPolicy(.accessory)
#else
app.setActivationPolicy(.regular)
#endif
app.delegate = delegate
app.run()
