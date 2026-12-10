// The Mac helper for Daily Planner. It keeps running in the background (launchd restarts it if it stops) and, about
// once a minute and right after anything changes in Calendar or Reminders:
//   - sends Apple Calendar events to the planner so they show on every device (read-only, as before);
//   - when Reminders sync is on in the app, sends the chosen Reminders lists and applies the changes the planner
//     sends back (create, edit, complete, delete). Apple Reminders stays the source of truth;
//   - creates, moves and deletes only the calendar events the planner itself made (marked with a dailyplanner: URL),
//     plus a "Focus Blocks" calendar when that is turned on. Appointments it did not make are never changed.
// The merging happens in the cloud (supabase/functions/mac, js/applesync.js); this file only reads and writes Apple.
//   --dry-run   read everything and print what would be sent; send and change nothing
//   --selftest  check the conversions without touching Apple or the network
import EventKit
import Foundation

let VERSION = "2.0"
let args = CommandLine.arguments
let support = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Daily Planner")
let marker = support.appendingPathComponent("last.json")
let stateFile = support.appendingPathComponent("state.json")

func log(_ msg: String) {
    let f = ISO8601DateFormatter()
    print("\(f.string(from: Date())) \(msg)")
    fflush(stdout)
}
func stop(_ msg: String, _ code: Int32 = 1) -> Never {
    FileHandle.standardError.write(Data((msg + "\n").utf8))
    // launchd starts it again; wait first so a setup problem doesn't spin.
    if !args.contains("--dry-run") && !args.contains("--selftest") { Thread.sleep(forTimeInterval: 600) }
    exit(code)
}

/* ---------- conversions (checked by --selftest) ---------- */

let days: DateFormatter = {
    let d = DateFormatter()
    d.locale = Locale(identifier: "en_US_POSIX")
    d.calendar = Calendar(identifier: .gregorian)
    d.dateFormat = "yyyy-MM-dd"
    return d
}()
let p2 = { (n: Int) in String(format: "%02d", n) }

// EventKit priority: 0 none, 1-4 high, 5 medium, 6-9 low. The planner: 0 none, 1 low, 2 medium, 3 high.
func prioFromApple(_ p: Int) -> Int { p == 0 ? 0 : p <= 4 ? 3 : p == 5 ? 2 : 1 }
func prioToApple(_ p: Int) -> Int { [0, 9, 5, 1][max(0, min(3, p))] }

// A reminder's due date as the planner's day and optional time.
func dueOf(_ c: DateComponents?) -> (String?, String?) {
    guard let c, let y = c.year, let m = c.month, let d = c.day else { return (nil, nil) }
    let day = "\(y)-\(p2(m))-\(p2(d))"
    if let h = c.hour { return (day, "\(p2(h)):\(p2(c.minute ?? 0))") }
    return (day, nil)
}
func componentsFor(day: String?, time: String?) -> DateComponents? {
    guard let day else { return nil }
    let p = day.split(separator: "-").compactMap { Int($0) }
    guard p.count == 3 else { return nil }
    var c = DateComponents(calendar: Calendar.current, timeZone: TimeZone.current, year: p[0], month: p[1], day: p[2])
    if let time {
        let t = time.split(separator: ":").compactMap { Int($0) }
        if t.count == 2 { c.hour = t[0]; c.minute = t[1] }
    }
    return c
}
func repeatText(_ rules: [EKRecurrenceRule]?) -> String? {
    guard let r = rules?.first else { return nil }
    let unit: String
    switch r.frequency {
    case .daily: unit = "day"
    case .weekly: unit = "week"
    case .monthly: unit = "month"
    case .yearly: unit = "year"
    @unknown default: unit = "time"
    }
    return r.interval == 1 ? "Every \(unit)" : "Every \(r.interval) \(unit)s"
}
// Items the planner made carry dailyplanner:<record id> in their URL.
func plannerId(_ u: URL?) -> String? {
    guard let u, u.scheme == "dailyplanner" else { return nil }
    let id = String(u.absoluteString.dropFirst("dailyplanner:".count))
    return id.isEmpty || id.count > 100 ? nil : id
}
func hex(_ c: CGColor?) -> String {
    guard let s = c?.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil)?.components, s.count >= 3 else { return "#6b7280" }
    return String(format: "#%02x%02x%02x", Int((s[0] * 255).rounded()), Int((s[1] * 255).rounded()), Int((s[2] * 255).rounded()))
}

if args.contains("--selftest") {
    var bad = 0
    func check(_ ok: Bool, _ what: String) { if !ok { bad += 1; print("FAIL \(what)") } }
    for p in 0...3 { check(prioFromApple(prioToApple(p)) == p, "priority \(p) round trip") }
    check(prioFromApple(3) == 3 && prioFromApple(7) == 1, "Apple priorities")
    let c = componentsFor(day: "2026-12-11", time: "09:05")
    check(dueOf(c) == ("2026-12-11", "09:05"), "due with time")
    check(dueOf(componentsFor(day: "2026-02-28", time: nil)) == ("2026-02-28", nil), "due without time")
    check(dueOf(nil) == (nil, nil), "no due")
    check(plannerId(URL(string: "dailyplanner:abc123")) == "abc123", "planner id")
    check(plannerId(URL(string: "https://example.com")) == nil, "other URL")
    check(repeatText([EKRecurrenceRule(recurrenceWith: .weekly, interval: 2, end: nil)]) == "Every 2 weeks", "repeat text")
    print(bad == 0 ? "selftest ok" : "selftest: \(bad) failed")
    exit(bad == 0 ? 0 : 1)
}

/* ---------- setup ---------- */

let info = Bundle.main.infoDictionary ?? [:]
guard let base = info["PlannerURL"] as? String, let apiKey = info["PlannerKey"] as? String, !base.isEmpty else { stop("Run install.sh again: the app was built without the sync settings.") }

func macKey() -> String {
    let p = Process(), out = Pipe()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/security")
    p.arguments = ["find-generic-password", "-s", "Daily Planner Mac key", "-w"]
    p.standardOutput = out
    p.standardError = Pipe()
    try? p.run()
    let data = out.fileHandleForReading.readDataToEndOfFile()
    p.waitUntilExit()
    let key = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    if p.terminationStatus != 0 || key.isEmpty { stop("No Mac key saved. Run install.sh again and paste the key from the app's settings.") }
    return key
}
let key = args.contains("--dry-run") ? "" : macKey()

let store = EKEventStore()
func ask(_ type: EKEntityType) -> Bool {
    let wait = DispatchSemaphore(value: 0)
    nonisolated(unsafe) var ok = false
    if type == .event { store.requestFullAccessToEvents { g, _ in ok = g; wait.signal() } }
    else { store.requestFullAccessToReminders { g, _ in ok = g; wait.signal() } }
    wait.wait()
    return ok
}
guard ask(.event) else { stop("Calendar access is off. Turn it on in System Settings > Privacy & Security > Calendars > Daily Planner Calendar.", 2) }

// What the planner last said: whether Reminders sync is on, which lists, the Focus Blocks calendar.
struct State: Codable { var remOn = false; var remLists: [String]? = nil; var focus: String? = nil; var focusId: String? = nil; var oldServer = false }
var state = (try? JSONDecoder().decode(State.self, from: Data(contentsOf: stateFile))) ?? State()
func saveState() {
    try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
    try? JSONEncoder().encode(state).write(to: stateFile)
}
// Reminders access is only asked for once Reminders sync is switched on in the app.
var remAccess: Bool? = EKEventStore.authorizationStatus(for: .reminder) == .fullAccess ? true : nil

/* ---------- reading Apple ---------- */

let finder = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
func links(_ e: EKEvent) -> [String] {
    var out: [String] = []
    func add(_ u: URL?) {
        guard let u, let scheme = u.scheme?.lowercased(), ["http", "https"].contains(scheme) else { return }
        let s = u.absoluteString
        if s.count <= 1000, !out.contains(s), out.count < 5 { out.append(s) }
    }
    add(e.url)
    for text in [e.location, e.notes].compactMap({ $0 }) where !text.isEmpty {
        let r = NSRange(text.startIndex..., in: text)
        for m in finder?.matches(in: text, options: [], range: r) ?? [] { add(m.url) }
    }
    return out
}

// The read-only feed (appointments), and the events the planner made (synced both ways).
func readEvents() -> (feed: [[String: Any]], mine: [[String: Any]]) {
    let cal = Calendar.current, today = cal.startOfDay(for: Date())
    let from = cal.date(byAdding: .day, value: -31, to: today)!, to = cal.date(byAdding: .day, value: 366, to: today)!
    var feed: [[String: Any]] = [], mine: [[String: Any]] = []
    for e in store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: nil)) {
        guard let start = e.startDate, let end = e.endDate, e.status != .canceled else { continue }
        if let rid = plannerId(e.url) {
            guard !e.hasRecurrenceRules else { continue }
            var row: [String: Any] = ["ext": e.calendarItemIdentifier, "rid": rid, "title": e.title ?? "", "notes": e.notes ?? "", "cal": e.calendar?.calendarIdentifier ?? "", "date": days.string(from: start)]
            if !e.isAllDay {
                let a = cal.dateComponents([.hour, .minute], from: start), b = cal.dateComponents([.hour, .minute], from: end)
                row["time"] = "\(p2(a.hour!)):\(p2(a.minute!))"
                row["end"] = "\(p2(b.hour!)):\(p2(b.minute!))"
            }
            mine.append(row)
            continue
        }
        var row: [String: Any] = [
            "id": "\(e.calendarItemIdentifier)-\(Int(start.timeIntervalSince1970))",
            "t": e.title ?? "Untitled", "cal": e.calendar?.title ?? "Calendar", "color": hex(e.calendar?.cgColor),
        ]
        if let loc = e.location, !loc.isEmpty { row["loc"] = String(loc.prefix(200)) }
        let found = links(e)
        if !found.isEmpty { row["links"] = found }
        if e.isAllDay {
            row["day"] = days.string(from: start)
            row["endDay"] = days.string(from: max(start, end.addingTimeInterval(-1)))
        } else {
            row["s"] = Int(start.timeIntervalSince1970)
            row["e"] = Int(end.timeIntervalSince1970)
        }
        feed.append(row)
    }
    feed.sort { ($0["id"] as! String) < ($1["id"] as! String) }
    return (feed, mine)
}

func fetch(_ p: NSPredicate) -> [EKReminder]? {
    let wait = DispatchSemaphore(value: 0)
    nonisolated(unsafe) var out: [EKReminder]? = nil
    store.fetchReminders(matching: p) { r in out = r; wait.signal() }
    _ = wait.wait(timeout: .now() + 60)
    return out
}
func remLists() -> [EKCalendar] { store.calendars(for: .reminder) }
// Open reminders, and those finished in the last 30 days, in the synced lists. complete is false if a read failed.
func readReminders() -> (rows: [[String: Any]], complete: Bool) {
    let lists = remLists().filter { state.remLists == nil || state.remLists!.contains($0.calendarIdentifier) }
    if lists.isEmpty { return ([], true) }
    let open = fetch(store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: lists))
    let done = fetch(store.predicateForCompletedReminders(withCompletionDateStarting: Date().addingTimeInterval(-30 * 86400), ending: nil, calendars: lists))
    var rows: [[String: Any]] = []
    for r in (open ?? []) + (done ?? []) {
        let (due, dueTime) = dueOf(r.dueDateComponents)
        var row: [String: Any] = [
            "ext": r.calendarItemIdentifier, "title": r.title ?? "", "notes": r.notes ?? "",
            "prio": prioFromApple(r.priority), "list": r.calendar?.calendarIdentifier ?? "", "listName": r.calendar?.title ?? "",
            "rrule": repeatText(r.recurrenceRules) ?? NSNull(),
        ]
        row["due"] = due ?? NSNull()
        row["dueTime"] = dueTime ?? NSNull()
        if r.isCompleted { row["done"] = Int((r.completionDate ?? Date()).timeIntervalSince1970 * 1000) }
        if let rid = plannerId(r.url) { row["rid"] = rid }
        rows.append(row)
    }
    return (rows, open != nil && done != nil)
}

/* ---------- writing Apple ---------- */

func str(_ v: Any?) -> String? { v as? String }
func findItem(_ ext: String?) -> EKCalendarItem? { ext.flatMap { store.calendarItem(withIdentifier: $0) } }

func setReminder(_ r: EKReminder, _ f: [String: Any]) {
    if let t = str(f["title"]) { r.title = t }
    if f.keys.contains("notes") { r.notes = str(f["notes"]).flatMap { $0.isEmpty ? nil : $0 } }
    if f.keys.contains("due") || f.keys.contains("dueTime") {
        let (d0, t0) = dueOf(r.dueDateComponents)
        let day = f.keys.contains("due") ? str(f["due"]) : d0, time = f.keys.contains("dueTime") ? str(f["dueTime"]) : t0
        r.dueDateComponents = componentsFor(day: day, time: day == nil ? nil : time)
        // Apple only alerts for a reminder with an alarm; a timed due date gets one at that time, as Reminders does.
        r.alarms?.forEach { if $0.absoluteDate != nil { r.removeAlarm($0) } }
        if let c = r.dueDateComponents, c.hour != nil, let at = Calendar.current.date(from: c) { r.addAlarm(EKAlarm(absoluteDate: at)) }
    }
    if let p = f["prio"] as? Int { r.priority = prioToApple(p) }
    if let d = f["done"] as? Bool { r.isCompleted = d }
    if let l = str(f["list"]), let cal = remLists().first(where: { $0.calendarIdentifier == l }) { r.calendar = cal }
}
func setEvent(_ e: EKEvent, _ f: [String: Any]) {
    if let t = str(f["title"]) { e.title = t }
    if f.keys.contains("notes") { e.notes = str(f["notes"]).flatMap { $0.isEmpty ? nil : $0 } }
    if let c = str(f["cal"]), let cal = store.calendar(withIdentifier: c), cal.allowsContentModifications { e.calendar = cal }
    let cal = Calendar.current
    let (d0, t0) = (e.startDate.map { days.string(from: $0) }, e.isAllDay ? nil : e.startDate.map { let c = cal.dateComponents([.hour, .minute], from: $0); return "\(p2(c.hour!)):\(p2(c.minute!))" })
    let e0 = e.isAllDay ? nil : e.endDate.map { let c = cal.dateComponents([.hour, .minute], from: $0); return "\(p2(c.hour!)):\(p2(c.minute!))" }
    let day = f.keys.contains("date") ? str(f["date"]) : d0
    let time = f.keys.contains("time") ? str(f["time"]) : t0
    let end = f.keys.contains("end") ? str(f["end"]) : e0
    guard let day, let startC = componentsFor(day: day, time: time), let start = cal.date(from: startC) else { return }
    if time == nil {
        e.isAllDay = true; e.startDate = start; e.endDate = start
    } else {
        e.isAllDay = false; e.startDate = start
        var stop = end.flatMap { componentsFor(day: day, time: $0) }.flatMap { cal.date(from: $0) } ?? start.addingTimeInterval(3600)
        if stop <= start { stop = cal.date(byAdding: .day, value: 1, to: stop)! } // ends after midnight
        e.endDate = stop
    }
}

// Applies one change from the planner. Returns an error message, or nil.
func apply(_ op: [String: Any]) -> String? {
    let kind = str(op["kind"]), what = str(op["op"]), f = op["fields"] as? [String: Any] ?? [:]
    guard let rid = str(op["rid"]) else { return "no id" }
    do {
        if kind == "rem" {
            guard remAccess == true else { return "no Reminders access" }
            switch what {
            case "create":
                // Already there (an earlier reply was lost)? Then the next snapshot links it; do not make a second.
                if let all = fetch(store.predicateForReminders(in: remLists())), all.contains(where: { plannerId($0.url) == rid }) { return nil }
                guard let l = str(f["list"]), let cal = remLists().first(where: { $0.calendarIdentifier == l }) else { return "list not found" }
                let r = EKReminder(eventStore: store)
                r.calendar = cal
                r.url = URL(string: "dailyplanner:\(rid)")
                setReminder(r, f)
                try store.save(r, commit: false)
            case "update":
                guard let r = findItem(str(op["ext"])) as? EKReminder else { return "reminder not found" }
                setReminder(r, f)
                try store.save(r, commit: false)
            case "delete":
                guard let r = findItem(str(op["ext"])) as? EKReminder else { return nil }
                try store.remove(r, commit: false)
            default: return "unknown op"
            }
        } else if kind == "cal" {
            switch what {
            case "create":
                if readEvents().mine.contains(where: { str($0["rid"]) == rid }) { return nil }
                guard let c = str(f["cal"]), let cal = store.calendar(withIdentifier: c), cal.allowsContentModifications else { return "calendar not writable" }
                let e = EKEvent(eventStore: store)
                e.calendar = cal
                e.url = URL(string: "dailyplanner:\(rid)")
                setEvent(e, f)
                guard e.startDate != nil else { return "no date" }
                try store.save(e, span: .thisEvent, commit: false)
            case "update", "delete":
                // Only events this planner made; anything else is read-only, whatever the request says.
                guard let e = findItem(str(op["ext"])) as? EKEvent else { return nil }
                guard plannerId(e.url) == rid else { return "refused: not made by Daily Planner" }
                if what == "update" { setEvent(e, f); try store.save(e, span: .thisEvent, commit: false) }
                else { try store.remove(e, span: .thisEvent, commit: false) }
            default: return "unknown op"
            }
        }
    } catch { return error.localizedDescription }
    return nil
}

// The Focus Blocks calendar, made once in the default calendar account when the app asks for it.
func focusCalendar() -> EKCalendar? {
    guard let name = state.focus else { return nil }
    if let id = state.focusId, let c = store.calendar(withIdentifier: id) { return c }
    if let c = store.calendars(for: .event).first(where: { $0.title == name && $0.allowsContentModifications }) { state.focusId = c.calendarIdentifier; saveState(); return c }
    guard let src = store.defaultCalendarForNewEvents?.source else { return nil }
    let c = EKCalendar(for: .event, eventStore: store)
    c.title = name
    c.source = src
    c.cgColor = CGColor(red: 1, green: 0.54, blue: 0.36, alpha: 1)
    do { try store.saveCalendar(c, commit: true) } catch { log("Could not make the \(name) calendar: \(error.localizedDescription)"); return nil }
    state.focusId = c.calendarIdentifier; saveState()
    return c
}

/* ---------- talking to the planner ---------- */

func post(_ path: String, _ payload: [String: Any]) -> (Int, Data?, String?) {
    var req = URLRequest(url: URL(string: base + path)!, timeoutInterval: 60)
    req.httpMethod = "POST"
    req.setValue(apiKey, forHTTPHeaderField: "apikey")
    req.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try? JSONSerialization.data(withJSONObject: payload)
    let done = DispatchSemaphore(value: 0)
    nonisolated(unsafe) var out: (Int, Data?, String?) = (0, nil, nil)
    URLSession.shared.dataTask(with: req) { body, res, err in
        out = ((res as? HTTPURLResponse)?.statusCode ?? 0, body, err?.localizedDescription)
        done.signal()
    }.resume()
    done.wait()
    return out
}

// One round: read Apple, send it, apply what comes back. Returns seconds until the next round.
func cycle() -> Double {
    store.refreshSourcesIfNecessary()
    var errors: [String] = []
    if state.remOn && remAccess == nil {
        remAccess = ask(.reminder)
        if remAccess == false { errors.append("Reminders access is off. Turn it on in System Settings > Privacy & Security > Reminders > Daily Planner Calendar.") }
    }
    _ = focusCalendar()
    let (feed, mine) = readEvents()
    let feedData = (try? JSONSerialization.data(withJSONObject: feed, options: [.sortedKeys])) ?? Data()
    let feedChanged = (try? Data(contentsOf: marker)) != feedData
    let rem: (rows: [[String: Any]], complete: Bool) = state.remOn && remAccess == true ? readReminders() : ([], false)
    let lists = remAccess == true ? remLists().map { ["id": $0.calendarIdentifier, "title": $0.title, "color": hex($0.cgColor)] } : []
    let cals = store.calendars(for: .event).filter { $0.allowsContentModifications }.map {
        ["id": $0.calendarIdentifier, "title": $0.title, "color": hex($0.cgColor), "focus": $0.calendarIdentifier == state.focusId] as [String: Any]
    }

    if args.contains("--dry-run") {
        print("\(feed.count) calendar events (\(feedChanged ? "changed" : "unchanged")), \(mine.count) made by Daily Planner, \(rem.rows.count) reminders in \(lists.count) lists (sync \(state.remOn ? "on" : "off")), \(cals.count) writable calendars. Nothing was sent or changed.")
        exit(0)
    }

    // An older cloud without the `mac` function: send the calendar the old way.
    if state.oldServer {
        if feedChanged {
            let (code, _, err) = post("/rest/v1/rpc/put_apple", ["key": key, "data": ["v": 1, "events": feed]])
            if err == nil && (200..<300).contains(code) { try? feedData.write(to: marker); log("Uploaded \(feed.count) events.") }
            else { log("Upload failed (\(code)) \(err ?? "")") }
        }
        state.oldServer = false // try the new way again next round
        return 900
    }

    var payload: [String: Any] = [
        "key": key, "version": VERSION, "lists": lists, "cals": cals, "errors": errors,
        "access": ["events": true, "reminders": remAccess == nil ? "not asked" : remAccess! ? "granted" : "denied"],
        "events": mine, "calComplete": true,
    ]
    if feedChanged { payload["feed"] = ["events": feed] }
    if state.remOn && remAccess == true { payload["reminders"] = rem.rows; payload["remComplete"] = rem.complete }
    let (code, data, err) = post("/functions/v1/mac", payload)
    if let err { log("Could not reach the planner: \(err)"); return 120 }
    if code == 404 { state.oldServer = true; return 1 }
    let reply = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
    if code == 401 { stop("The Mac key was not accepted. Make a new one in the app's settings and run install.sh again.") }
    guard (200..<300).contains(code) else { log("The planner answered \(code): \(reply["error"] ?? "")"); return 120 }
    if feedChanged { try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true); try? feedData.write(to: marker) }

    let remWas = state.remOn
    state.remOn = reply["remOn"] as? Bool ?? false
    state.remLists = reply["remLists"] as? [String]
    state.focus = reply["focus"] as? String
    saveState()

    let ops = reply["ops"] as? [[String: Any]] ?? []
    var applied = 0
    for op in ops {
        if let e = apply(op) { log("Skipped \(op["op"] ?? "") \(op["kind"] ?? ""): \(e)") } else { applied += 1 }
    }
    if !ops.isEmpty {
        do { try store.commit() } catch { log("Could not save to Apple: \(error.localizedDescription)") }
        log("Applied \(applied) of \(ops.count) changes from the planner.")
    }
    if feedChanged { log("Sent \(feed.count) calendar events.") }
    // Changes were just made (or sync was just switched on): go again soon to confirm them.
    if !ops.isEmpty || state.remOn != remWas { return 5 }
    return max(5, min(900, reply["next"] as? Double ?? 60))
}

if args.contains("--dry-run") { _ = cycle() }

// Wake up early when Calendar or Reminders change (a short pause lets a burst of changes settle).
let wake = DispatchSemaphore(value: 0)
NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: store, queue: nil) { _ in wake.signal() }
log("Daily Planner helper \(VERSION) running.")
while true {
    let next = cycle()
    if wake.wait(timeout: .now() + next) == .success {
        Thread.sleep(forTimeInterval: 3)
        while wake.wait(timeout: .now()) == .success {} // drain
    }
}
