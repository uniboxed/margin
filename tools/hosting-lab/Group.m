// Disposable full-screen group test. Never link this into Margin.
// run.sh pins the live test to the OS build where the private calls were checked.
// Only this executable and its children are moved on a new empty display.
#include "margin_ffi.h"
#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
#import <dlfcn.h>
#import <objc/message.h>
#import <objc/runtime.h>
#import <signal.h>
#include <poll.h>
#include <sys/sysctl.h>
#import <unistd.h>
@interface DisplaySetup : NSObject
@property unsigned maxPixelsWide, maxPixelsHigh, serialNum, serialNumber, productID, vendorID;
@property(strong) id queue;
@property(copy) NSString *name;
@property CGPoint whitePoint, redPrimary, greenPrimary, bluePrimary;
@property CGSize sizeInMillimeters;
@end
@interface DisplayMode : NSObject
- (id)initWithWidth:(unsigned)w height:(unsigned)h refreshRate:(double)hz;
@end
@interface Settings : NSObject
@property(copy) NSArray *modes;
@property unsigned hiDPI;
@end
@interface TestDisplay : NSObject
- (id)initWithDescriptor:(id)d;
- (BOOL)applySettings:(id)s;
@property(readonly) unsigned displayID;
@end
typedef uint64_t Sid;
static unsigned cid;
static CFArrayRef (*tiles)(unsigned, Sid);
static int (*moveTile)(unsigned, Sid, Sid, Sid);
static CFDictionaryRef (*values)(unsigned, Sid);
static void (*setVals)(unsigned, Sid, CFDictionaryRef);
static NSArray *readTiles(Sid sid) { return CFBridgingRelease(tiles(cid, sid)); }
static NSDictionary *val(Sid sid) { return CFBridgingRelease(values(cid, sid)); }
static CFArrayRef (*displayList)(unsigned);
static Sid (*activeSpace)(unsigned);
static CFArrayRef (*spaceList)(unsigned, int, CFArrayRef);
static int (*bounds)(unsigned, unsigned, CGRect *);
static void (*reserve)(unsigned, Sid, Sid, double, double, double, double);
static void (*show)(unsigned, CFStringRef, Sid);
static BOOL load(void) {
  void *lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LOCAL | RTLD_LAZY);
  if (!lib)
    return NO;
  unsigned (*get)(void) = dlsym(lib, "SLSMainConnectionID");
  tiles = dlsym(lib, "SLSSpaceCopyTileSpaces");
  moveTile = dlsym(lib, "SLSSpaceTileMoveToSpaceAtIndex");

  values = dlsym(lib, "SLSSpaceCopyValues");
  setVals = dlsym(lib, "SLSSpaceSetValues");
  if (!tiles || !moveTile || !values)
    return NO;
  displayList = dlsym(lib, "SLSCopyManagedDisplaySpaces");
  activeSpace = dlsym(lib, "SLSGetActiveSpace");
  spaceList = dlsym(lib, "SLSCopySpacesForWindows");
  bounds = dlsym(lib, "SLSGetWindowBounds");
  reserve = dlsym(lib, "SLSSpaceSetEdgeReservation");
  show = dlsym(lib, "SLSManagedDisplaySetCurrentSpace");
  return get && displayList && activeSpace && spaceList && bounds && reserve && show && (cid = get());
}
static void tick(double t) {
  NSDate *end = [NSDate dateWithTimeIntervalSinceNow:t];
  while (end.timeIntervalSinceNow > 0) {
    @autoreleasepool {
      NSEvent *e = [NSApp nextEventMatchingMask:NSEventMaskAny
                                      untilDate:end
                                         inMode:NSDefaultRunLoopMode
                                        dequeue:YES];
      if (e)
        [NSApp sendEvent:e];
      [NSApp updateWindows];
    }
  }
}
static double now(void) { return NSProcessInfo.processInfo.systemUptime; }
static BOOL waitFor(double t, BOOL (^check)(void)) {
  double end = now() + t;
  do {
    if (check())
      return YES;
    tick(0.0015);
  } while (now() < end);
  return check();
}
static NSScreen *screen(unsigned ident) {
  for (NSScreen *s in NSScreen.screens)
    if ([s.deviceDescription[@"NSScreenNumber"] unsignedIntValue] == ident)
      return s;
  return nil;
}
// MARGIN_LAB_IGNORE_SPACES (comma-separated ids): leftover full-screen Spaces from an earlier run, named by whoever runs
// the lab, left out of every read here. macOS 27.3 keeps one that holds a closed window's placeholder until logout
// (decisions/2026-12-18-placeholder-tiles.md) and moves it back onto the test display as that display is attached.
// Nothing of it is touched; every other Space is checked as before.
static NSDictionary *spaces(void) {
  static NSSet *ignored;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSMutableSet *set = [NSMutableSet set];
    for (NSString *part in [@(getenv("MARGIN_LAB_IGNORE_SPACES") ?: "") componentsSeparatedByString:@","])
      if (part.longLongValue > 0) [set addObject:@(part.longLongValue)];
    ignored = set;
  });
  NSMutableDictionary *d = [NSMutableDictionary dictionary];
  for (NSDictionary *item in CFBridgingRelease(displayList(cid)))
    if (item[@"Display Identifier"]) {
      if (!ignored.count) { d[item[@"Display Identifier"]] = item; continue; }
      NSMutableDictionary *row = [item mutableCopy];
      row[@"Spaces"] = [item[@"Spaces"] filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *space, NSDictionary *bindings) {
        (void)bindings;
        return ![ignored containsObject:@([space[@"id64"] longLongValue])];
      }]];
      d[item[@"Display Identifier"]] = row;
    }
  return d;
}
static NSArray *on(unsigned wid) {
  return CFBridgingRelease(spaceList(cid, 7, (__bridge CFArrayRef) @[ @(wid) ]));
}
static Sid current(NSString *key) { return [spaces()[key][@"Current Space"][@"id64"] unsignedLongLongValue]; }
// Only a positive observation of both original Spaces proves that the
// temporary one has gone. A missing display or partial list proves nothing.
static BOOL groupRestored(NSDictionary *display, Sid desktop, Sid group) {
  NSArray *rows = display[@"Spaces"];
  if (!desktop || !group || desktop == group || ![rows isKindOfClass:NSArray.class] || rows.count != 2 ||
      ![display[@"Current Space"] isKindOfClass:NSDictionary.class] ||
      ![display[@"Current Space"][@"id64"] isEqual:@(group)])
    return NO;
  BOOL home = NO, full = NO;
  for (NSDictionary *entry in rows) {
    if (![entry isKindOfClass:NSDictionary.class])
      return NO;
    home |= [entry[@"id64"] isEqual:@(desktop)] && [entry[@"type"] isEqual:@0];
    full |= [entry[@"id64"] isEqual:@(group)] && [entry[@"type"] isEqual:@4];
  }
  return home && full;
}
static BOOL checkGroupRestoration(void) {
  NSDictionary *desk = @{@"id64" : @9, @"type" : @0}, *group = @{@"id64" : @15, @"type" : @4};
  NSDictionary *helper = @{@"id64" : @21, @"type" : @4};
  BOOL (^restored)(NSArray *, NSDictionary *) = ^BOOL(NSArray *list, NSDictionary *active) {
    return groupRestored(@{@"Spaces" : list, @"Current Space" : active}, 9, 15);
  };
  return restored(@[ desk, group ], group) && restored(@[ group, desk ], group) &&
         !groupRestored(nil, 9, 15) && !restored(@[], group) && !restored(@[ group ], group) &&
         !restored(@[ desk, group, helper ], group) && !restored(@[ desk, group ], desk) &&
         !restored(@[ group, group ], group) && !restored(@[ desk, helper ], group) &&
         !restored(@[ desk, @{@"id64" : @15, @"type" : @0} ], group);
}
static BOOL owns(unsigned wid, pid_t child) {
  NSArray *list = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, wid));
  return [list.firstObject[(__bridge id)kCGWindowOwnerPID] intValue] == child;
}
static Sid isFull(NSString *key, unsigned wid, pid_t child) {
  if (!owns(wid, child))
    return 0;
  NSArray *where = on(wid);
  if (where.count != 1)
    return 0;
  for (NSDictionary *item in spaces()[key][@"Spaces"])
    if ([item[@"id64"] isEqual:where.firstObject] && [item[@"type"] intValue] == 4)
      return [item[@"id64"] unsignedLongLongValue];
  return 0;
}
static volatile sig_atomic_t stop;
static void term(int sig) {
  (void)sig;
  stop = 1;
}
// Test keys are posted to a verified child pid, never the global event stream.
// Report the actual key window from inside that child.
// One dedicated pipe per guest. A key acknowledgement is one atomic
// write, with no file creation, directory scans or disk flush on input.
typedef struct {
  unsigned window, sequence;
  double dispatched;
} KeyReceipt;
static unsigned received;
// A real, cancellable AppKit close. Only the fixture that opened this sheet
// can dismiss it. No global key or accessibility action touches a dialog.
@interface CloseQuestion : NSObject <NSWindowDelegate>
@property(strong) NSAlert *alert;
@property BOOL cancelled;
@end
@implementation CloseQuestion
- (BOOL)windowShouldClose:(NSWindow *)window {
  if (!self.alert) {
    self.alert = [NSAlert new];
    self.alert.messageText = @"Close the test document?";
    [self.alert addButtonWithTitle:@"Cancel"];
    __weak CloseQuestion *question = self;
    [self.alert beginSheetModalForWindow:window
                       completionHandler:^(NSModalResponse result) {
                         question.cancelled = result == NSAlertFirstButtonReturn;
                         fprintf(stderr, "cancel completion %ld\n", (long)result);
                       }];
  }
  return NO;
}
@end

static int childMain(unsigned ident, pid_t parent, NSString *path) {
  signal(SIGTERM, term);
  [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                        handler:^NSEvent *(NSEvent *event) {
                                          if (event.keyCode == 0 && NSApp.active &&
                                              event.window == NSApp.keyWindow &&
                                              event.window.screen == screen(ident) && getppid() == parent) {
                                            KeyReceipt ack = {(unsigned)event.window.windowNumber,
                                                              ++received, now()};
                                            if (write(STDOUT_FILENO, &ack, sizeof ack) != sizeof ack)
                                              stop = 1;
                                            return nil;
                                          }
                                          return event;
                                        }];
  if (!ident || ident == CGMainDisplayID() || !screen(ident) || CGDisplayIsInMirrorSet(ident) ||
      !NSScreen.screensHaveSeparateSpaces || getppid() != parent || parent <= 1)
    return 11;
  NSMutableArray<NSWindow *> *windows = [NSMutableArray array];
  CloseQuestion *question = nil;
  BOOL dismissing = NO;
  double end = now() + (getenv("MARGIN_LAB_TWIN") ? 150 : 86);
  while (!stop && getppid() == parent && screen(ident) && now() < end) {
    @autoreleasepool {
      NSString *next = [path stringByAppendingFormat:@"-%lu", (unsigned long)windows.count];
      if ([[NSFileManager defaultManager] fileExistsAtPath:[next stringByAppendingString:@"-go"]]) {
        NSScreen *s = screen(ident);
        if (!s || !NSScreen.screensHaveSeparateSpaces || getppid() != parent ||
            windows.count >= (getenv("MARGIN_LAB_TWIN") ? 2 : 1))
          return 12;
        NSRect rect = NSMakeRect(NSMinX(s.frame) + 70, NSMinY(s.frame) + 70, 760, 535);
        NSWindow *w =
            [[NSWindow alloc] initWithContentRect:rect
                                        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                                  NSWindowStyleMaskResizable
                                          backing:NSBackingStoreBuffered
                                            defer:NO];
        w.collectionBehavior =
            NSWindowCollectionBehaviorFullScreenPrimary | NSWindowCollectionBehaviorFullScreenAllowsTiling;
        w.releasedWhenClosed = NO;
        w.restorable = NO;
        w.title = @"Temporary test window";
        w.animationBehavior = NSWindowAnimationBehaviorNone;
        w.tabbingMode = NSWindowTabbingModeDisallowed;
        [w setFrameOrigin:rect.origin];
        if (w.screen != s || !NSContainsRect(s.frame, w.frame))
          return 13;
        [w orderFrontRegardless];
        tick(.18);
        if (!screen(ident) || w.screen != screen(ident))
          return 14;
        [windows addObject:w];
        CGRect r = CGRectZero;
        if (!load() || bounds(cid, (unsigned)w.windowNumber, &r))
          return 18;
        [@{@"window" : @(w.windowNumber), @"frame" : NSStringFromRect(r)} writeToFile:next atomically:YES];
        if (windows.count == 1) {
          if (getenv("MARGIN_LAB_INTERFACE")) {
            [NSNotificationCenter.defaultCenter
                addObserverForName:NSWindowDidEnterFullScreenNotification
                            object:w
                             queue:nil
                        usingBlock:^(NSNotification *note) {
                          if (getppid() == parent && screen(ident) && [note.object screen] == screen(ident))
                            [[NSData data] writeToFile:[next stringByAppendingString:@"-entered"]
                                            atomically:YES];
                        }];
          }
          [w toggleFullScreen:nil];
        } else if (windows.count == 2) {
          // (MARGIN_LAB_TWIN: a second window of the same app, into full screen too.)
          [w toggleFullScreen:nil];
        }
      }
      // (MARGIN_LAB_TWIN: the second window closed, alone in its own full-screen Space by then, which goes with it.)
      if (windows.count == 2 && [NSFileManager.defaultManager fileExistsAtPath:[path stringByAppendingString:@"-close1"]]) {
        [windows[1] close];
        [windows removeObjectAtIndex:1];
      }
      if (windows.count && !question &&
          [NSFileManager.defaultManager fileExistsAtPath:[path stringByAppendingString:@"-ask"]]) {
        NSWindow *w = windows.firstObject;
        if (!w.keyWindow || w.screen != screen(ident) || w.attachedSheet)
          return 16;
        question = [CloseQuestion new];
        w.delegate = question;
        [w performClose:nil];
      }
      if (question && !dismissing && question.alert.window.isKeyWindow &&
          [NSFileManager.defaultManager fileExistsAtPath:[path stringByAppendingString:@"-cancel"]]) {
        NSWindow *w = windows.firstObject;
        if (!w.attachedSheet || w.attachedSheet != question.alert.window || w.screen != screen(ident))
          return 17;
        dismissing = YES;
        [question.alert.buttons.firstObject performClick:nil];
      }
      if (dismissing && question.cancelled && !windows.firstObject.attachedSheet && question.alert) {
        windows.firstObject.delegate = nil;
        question.alert = nil;
        [@{} writeToFile:[path stringByAppendingString:@"-answered"] atomically:YES];
      }
      if (windows.count &&
          [[NSFileManager defaultManager] fileExistsAtPath:[path stringByAppendingString:@"-quit"]]) {
        NSWindow *w = windows.firstObject;
        if (w.screen == screen(ident) && w.isVisible && getppid() == parent && !w.attachedSheet) {
          if (getenv("MARGIN_LAB_ABRUPT"))
            _exit(0);
          [w close];
          tick(.24);
          return 0;
        }
        return 15;
      }
      tick(.012);
    }
  }
  for (NSWindow *w in windows.reverseObjectEnumerator) {
    if (w.styleMask & NSWindowStyleMaskFullScreen) {
      [w toggleFullScreen:nil];
      tick(.60);
    }
    [w orderOut:nil];
    [w close];
    tick(.12);
  }
  return 0;
}
static TestDisplay *makeDisplay(void) {
  DisplaySetup *cfg = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
  if (!cfg)
    return nil;
  cfg.name = @"Temporary Margin display";
  cfg.queue = dispatch_get_main_queue();
  cfg.vendorID = 472;
  cfg.productID = 4319;
  cfg.serialNum = 773801;
  cfg.serialNumber = 773801;
  cfg.maxPixelsWide = 1400;
  cfg.maxPixelsHigh = 900;
  cfg.sizeInMillimeters = CGSizeMake(320, 206);
  cfg.redPrimary = CGPointMake(.64, .33);
  cfg.greenPrimary = CGPointMake(.30, .60);
  cfg.bluePrimary = CGPointMake(.15, .06);
  cfg.whitePoint = CGPointMake(.3127, .3290);
  DisplayMode *mode = [[NSClassFromString(@"CGVirtualDisplayMode") alloc] initWithWidth:1400
                                                                                 height:900
                                                                            refreshRate:60];
  Settings *settings = [NSClassFromString(@"CGVirtualDisplaySettings") new];
  if (!mode || !settings)
    return nil;
  settings.modes = @[ mode ];
  settings.hiDPI = 0;
  TestDisplay *d = [[NSClassFromString(@"CGVirtualDisplay") alloc] initWithDescriptor:cfg];
  if (![d applySettings:settings])
    return nil;
  return d;
}
static void frame(const char *label, unsigned wid) {
  CGRect r = CGRectZero;
  int err = bounds(cid, wid, &r);
  printf("%s window=%u bounds=%s err=%d\n", label, wid, NSStringFromRect(r).UTF8String, err);
}
static BOOL idle(void) {
  if (stop || CGDisplayIsAsleep(CGMainDisplayID()))
    return NO;
  NSDictionary *session = CFBridgingRelease(CGSessionCopyCurrentDictionary());
  if (!session || [session[@"CGSSessionScreenIsLocked"] boolValue])
    return NO;
  for (NSNumber *n in @[ @1, @3, @5, @6, @7, @10, @22, @25 ]) {
    if (CGEventSourceSecondsSinceLastEventType(kCGEventSourceStateHIDSystemState, n.intValue) < 180)
      return NO;
  }
  return YES;
}
static BOOL isolated(NSDictionary *before, NSDictionary *rows, NSString *key, unsigned display) {
  if (!NSScreen.screensHaveSeparateSpaces || !screen(display) || CGDisplayIsInMirrorSet(display) ||
      display == CGMainDisplayID() || before[key] || !rows[key] || rows.count != before.count + 1)
    return NO;
  for (NSString *other in before) {
    if (![[rows[other][@"Spaces"] valueForKey:@"id64"]
            isEqual:[before[other][@"Spaces"] valueForKey:@"id64"]] ||
        ![rows[other][@"Current Space"][@"id64"] isEqual:before[other][@"Current Space"][@"id64"]])
      return NO;
  }
  return YES;
}
static BOOL safe(NSDictionary *before, NSString *key, unsigned display) {
  return idle() && isolated(before, spaces(), key, display);
}
static NSWindow *window(NSScreen *s) {
  NSWindow *w =
      [[NSWindow alloc] initWithContentRect:NSMakeRect(NSMinX(s.frame) + 65, NSMinY(s.frame) + 65, 590, 490)
                                  styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable |
                                            NSWindowStyleMaskClosable | NSWindowStyleMaskFullSizeContentView
                                    backing:NSBackingStoreBuffered
                                      defer:NO];
  w.collectionBehavior =
      NSWindowCollectionBehaviorFullScreenPrimary | NSWindowCollectionBehaviorFullScreenAllowsTiling;
  w.releasedWhenClosed = NO;
  w.restorable = NO;
  w.tabbingMode = NSWindowTabbingModeDisallowed;
  w.ignoresMouseEvents = YES;
  w.title = @"Disposable test panel";
  w.opaque = NO;
  w.backgroundColor = NSColor.clearColor;
  [w setFrameOrigin:NSMakePoint(NSMinX(s.frame) + 65, NSMinY(s.frame) + 65)];
  return w;
}
// The supervisor owns the temporary display and all fixture processes.
// Losing the process that owns the base must not also destroy the display.
static int ownerMain(unsigned ident, pid_t parent, NSString *channel) {
  if (parent <= 1 || parent != getppid() || !ident || ident == CGMainDisplayID() ||
      CGDisplayIsInMirrorSet(ident) || !screen(ident))
    return 10;
  NSWindow *w = window(screen(ident));
  if (w.screen != screen(ident))
    return 11;
  if ([channel hasSuffix:@"-exchange"]) {
    SEL bg = NSSelectorFromString(@"_enterFullScreenModeForRestoration");
    Method method = class_getInstanceMethod(NSWindow.class, bg);
    if (!method || strcmp(method_getTypeEncoding(method), "v16@0:8"))
      return 13;
    void (*restore)(id, SEL) = (void *)method_getImplementation(method);
    restore(w, bg);
    tick(.55);
    [@{@"window" : @(w.windowNumber)} writeToFile:channel atomically:YES];
    double deadline = now() + 18;
    while (!stop && parent == getppid() && screen(ident) && now() < deadline) {
      if ([[NSFileManager defaultManager] fileExistsAtPath:[channel stringByAppendingString:@"-exit"]])
        _exit(47);
      tick(.012);
    }
    [w close];
    return 0;
  }
  w.minFullScreenContentSize = NSMakeSize(48, 32);
  w.maxFullScreenContentSize = NSMakeSize(48, 900);
  [w orderFrontRegardless];
  tick(.1);
  if (w.screen != screen(ident) || !screen(ident) || parent != getppid())
    return 12;
  [w toggleFullScreen:nil];
  tick(1);
  if (!load() || !idle() || !setVals || !screen(ident) || screen(ident) != w.screen ||
      !owns(w.windowNumber, getpid()))
    return 14;
  NSArray *local = on(w.windowNumber);
  Sid parentSpace = [local.firstObject unsignedLongLongValue];
  Sid tile = [readTiles(parentSpace).firstObject unsignedLongLongValue];
  if (!parentSpace || local.count != 1 || readTiles(parentSpace).count != 1 ||
      [val(tile)[@"TileWindowID"] intValue] != w.windowNumber || [val(parentSpace)[@"type"] intValue] != 4)
    return 15;
  setVals(
      cid, parentSpace,
      (__bridge CFDictionaryRef)
          @{@"Max Tile Config" : @{@"Width" : @6, @"Height" : @1}});
  tick(.12);
  [@{@"window" : @(w.windowNumber)} writeToFile:channel atomically:YES];
  double deadline = now() + 70;
  while (!stop && parent == getppid() && screen(ident) && now() < deadline) {
    if ([[NSFileManager defaultManager] fileExistsAtPath:[channel stringByAppendingString:@"-exit"]])
      _exit(47);
    tick(.02);
  }
  [w close];
  return 0;
}
static pid_t front(void) { return NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier; }
static BOOL trigger(NSString *channel, NSString *suffix) {
  return [[NSData data] writeToFile:[channel stringByAppendingString:suffix] atomically:YES];
}
static BOOL matchesIn(NSArray *order, unsigned wid, Sid tile, Sid space, pid_t owner) {
  return wid && tile && owns(wid, owner) && [on(wid) isEqual:@[ @(space) ]] &&
         [val(tile)[@"TileWindowID"] unsignedIntValue] == wid && [order containsObject:@(tile)];
}
static BOOL matches(unsigned wid, Sid tile, Sid space, pid_t owner) {
  return matchesIn(readTiles(space), wid, tile, space, owner);
}
// Only a live, verified window can establish the identity of a later empty
// slot. An app name alone, a reused tile or a missing value proves nothing.
static BOOL recordedOwner(NSDictionary *saved, NSDictionary *current, unsigned wid, NSString *uuid) {
  NSString *app = saved[@"appName"];
  return wid && uuid.length && [app isKindOfClass:NSString.class] && app.length &&
         [app isEqual:current[@"appName"]] && [saved[@"TileWindowID"] isEqual:@(wid)] &&
         [[saved[@"uuid"] description] isEqual:uuid] && [[current[@"uuid"] description] isEqual:uuid] &&
         ([current[@"fs_wid"] isEqual:@(wid)] || [current[@"fs_wid"] isEqual:@0]);
}
static BOOL checkRecordedOwner(void) {
  NSDictionary *saved = @{@"appName" : @"Example", @"TileWindowID" : @4, @"uuid" : @"original"};
  NSMutableDictionary *empty = [@{@"appName" : @"Example", @"fs_wid" : @0, @"uuid" : @"original"} mutableCopy];
  if (!recordedOwner(saved, empty, 4, @"original") || recordedOwner(saved, empty, 7, @"original") ||
      recordedOwner(nil, empty, 4, @"original") || recordedOwner(saved, empty, 4, @"reused"))
    return NO;
  empty[@"fs_wid"] = @4;
  if (!recordedOwner(saved, empty, 4, @"original"))
    return NO;
  for (NSString *field in @[ @"appName", @"uuid", @"fs_wid" ]) {
    NSMutableDictionary *changed = empty.mutableCopy;
    changed[field] = [field isEqual:@"fs_wid"] ? (id)@8 : @"other";
    if (recordedOwner(saved, changed, 4, @"original"))
      return NO;
    [changed removeObjectForKey:field];
    if (recordedOwner(saved, changed, 4, @"original"))
      return NO;
  }
  return YES;
}
static BOOL verifiedPlaceholder(unsigned wid, Sid tile, NSString *uuid, Sid space, NSDictionary *saved) {
  NSDictionary *v = val(tile);
  unsigned snap = [v[@"TileWindowID"] unsignedIntValue];
  if (!v || !uuid || ![readTiles(space) containsObject:@(tile)])
    return NO;
  if (!snap && v[@"TileWindowID"] == nil && recordedOwner(saved, v, wid, uuid)) {
    NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, wid));
    return windows && windows.count == 0;
  }
  if (!snap || wid == snap || ([v[@"fs_wid"] unsignedIntValue] != wid && ![v[@"fs_wid"] isEqual:@0]) ||
      ![[v[@"uuid"] description] isEqual:uuid] || ![on(snap) isEqual:@[ @(space) ]])
    return NO;
  NSArray *l = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow, snap));
  return l.count == 1 && [l.firstObject[(__bridge id)kCGWindowOwnerName] isEqual:@"Window Server"] &&
         [l.firstObject[(__bridge id)kCGWindowLayer] intValue] == 0;
}

static NSMutableDictionary *windows;
static BOOL resolveGuest(unsigned wid, pid_t target) {
  if (!owns(wid, target))
    return NO;
  if (!AXIsProcessTrusted())
    return NO;
  AXUIElementRef app = AXUIElementCreateApplication(target);
  AXUIElementSetMessagingTimeout(app, .22);
  AXError (*number)(AXUIElementRef, unsigned *) = dlsym(RTLD_DEFAULT, "_AXUIElementGetWindow");
  if (!windows)
    windows = [NSMutableDictionary dictionary];
  if (!windows[@(wid)]) {
    CFTypeRef ls = NULL;
    AXError e = AXUIElementCopyAttributeValue(app, kAXWindowsAttribute, &ls);
    if (!e && number && ls && CFGetTypeID(ls) == CFArrayGetTypeID())
      for (id w in (__bridge NSArray *)ls) {
        AXUIElementRef win = (__bridge AXUIElementRef)w;
        unsigned n = 0;
        if (!number(win, &n) && n == wid && owns(wid, target)) {
          windows[@(wid)] = w;
          break;
        }
      }
    if (ls)
      CFRelease(ls);
  }
  AXUIElementRef w = (__bridge AXUIElementRef)windows[@(wid)];
  pid_t actual = 0;
  unsigned num = 0;
  CFRelease(app);
  if (!number || !w || AXUIElementGetPid(w, &actual) || target != actual || number(w, &num) || num != wid ||
      !owns(wid, target))
    return NO;
  AXUIElementSetMessagingTimeout(w, .22);
  return YES;
}
static BOOL selectGuest(pid_t target) {
  AXUIElementRef app = AXUIElementCreateApplication(target);
  AXUIElementSetMessagingTimeout(app, .22);
  BOOL ok = AXUIElementSetAttributeValue(app, kAXFrontmostAttribute, kCFBooleanTrue) == kAXErrorSuccess;
  CFRelease(app);
  return ok;
}
static BOOL focused(pid_t pid, unsigned w) {
  AXUIElementRef a = AXUIElementCreateApplication(pid);
  AXUIElementSetMessagingTimeout(a, .15);
  CFTypeRef f = NULL;
  AXError err = AXUIElementCopyAttributeValue(a, kAXFocusedWindowAttribute, &f);
  BOOL ok = !err && f && windows[@(w)] && CFEqual(f, (__bridge CFTypeRef)windows[@(w)]);
  if (f)
    CFRelease(f);
  CFRelease(a);
  return ok;
}

static id attribute(AXUIElementRef element, CFStringRef name) {
  CFTypeRef value = NULL;
  if (AXUIElementCopyAttributeValue(element, name, &value) != kAXErrorSuccess)
    return nil;
  return CFBridgingRelease(value);
}

// Open the system overview only in the explicit overview case. Inspect
// identifiers, positions and counts only. Never select any windows or read
// the labels on the person's other displays.
static NSArray *axChildren(AXUIElementRef item) {
  NSArray *children = attribute(item, kAXChildrenAttribute);
  return [children isKindOfClass:NSArray.class] ? children : nil;
}
static BOOL identified(id item, NSString *name) {
  return [attribute((__bridge AXUIElementRef)item, kAXIdentifierAttribute) isEqual:name];
}
static id childNamed(AXUIElementRef item, NSString *name) {
  for (id child in axChildren(item))
    if (identified(child, name))
      return child;
  return nil;
}
static NSArray *overviewDisplays(NSArray *services) {
  NSMutableArray *displays = [NSMutableArray array];
  BOOL read = NO;
  for (id service in services) {
    AXUIElementRef app = (__bridge AXUIElementRef)service;
    NSArray *roots = axChildren(app);
    if (!roots)
      continue;
    read = YES;
    for (id root in roots) {
      if (identified(root, @"mc.display"))
        [displays addObject:root];
      if (identified(root, @"mc"))
        for (id node in axChildren((__bridge AXUIElementRef)root))
          if (identified(node, @"mc.display"))
            [displays addObject:node];
    }
    if (displays.count)
      return displays;
  }
  return read ? displays : nil;
}
static BOOL elementCenter(id item, CGPoint *center) {
  if (!item)
    return NO;
  AXUIElementRef e = (__bridge AXUIElementRef)item;
  id position = attribute(e, kAXPositionAttribute), size = attribute(e, kAXSizeAttribute);
  CGPoint p;
  CGSize s;
  if (!position || !size || CFGetTypeID((__bridge CFTypeRef)position) != AXValueGetTypeID() ||
      CFGetTypeID((__bridge CFTypeRef)size) != AXValueGetTypeID() ||
      !AXValueGetValue((__bridge AXValueRef)position, kAXValueCGPointType, &p) ||
      !AXValueGetValue((__bridge AXValueRef)size, kAXValueCGSizeType, &s) || s.width <= 0 || s.height <= 0)
    return NO;
  *center = CGPointMake(p.x + s.width / 2, p.y + s.height / 2);
  return YES;
}
static BOOL overviewShortcut(BOOL open) {
  // Use the standard system shortcut only with a known test app key. No
  // event is posted if another key is held or the overview is already up.
  CGEventFlags held = CGEventSourceFlagsState(kCGEventSourceStateCombinedSessionState);
  if (held & (kCGEventFlagMaskControl | kCGEventFlagMaskSecondaryFn | kCGEventFlagMaskCommand |
              kCGEventFlagMaskAlternate | kCGEventFlagMaskShift))
    return NO;
  CGKeyCode code = open ? 126 : 53;
  CGEventRef down = CGEventCreateKeyboardEvent(NULL, code, true);
  CGEventRef up = CGEventCreateKeyboardEvent(NULL, code, false);
  BOOL ok = down && up && idle();
  if (ok) {
    CGEventFlags flags =
        open ? kCGEventFlagMaskControl | kCGEventFlagMaskNumericPad | kCGEventFlagMaskSecondaryFn : 0;
    CGEventSetFlags(down, flags);
    CGEventSetFlags(up, flags);
    CGEventPost(kCGSessionEventTap, down);
    CGEventPost(kCGSessionEventTap, up);
    if (open) {
      // Key-up with Control still set can otherwise leave the shortcut active.
      for (NSNumber *code in @[ @59, @63 ]) {
        if (CGEventSourceFlagsState(kCGEventSourceStateHIDSystemState) &
            (kCGEventFlagMaskControl | kCGEventFlagMaskSecondaryFn | kCGEventFlagMaskCommand |
             kCGEventFlagMaskAlternate | kCGEventFlagMaskShift))
          break;
        CGEventRef lift = CGEventCreateKeyboardEvent(NULL, code.unsignedShortValue, false);
        if (!lift)
          continue;
        CGEventSetType(lift, kCGEventFlagsChanged);
        CGEventSetFlags(lift, 0);
        CGEventPost(kCGSessionEventTap, lift);
        CFRelease(lift);
        tick(.06);
      }
    }
    tick(.06);
    if (open)
      printf("Overview shortcut modifiers released %d\n",
             !(CGEventSourceFlagsState(kCGEventSourceStateCombinedSessionState) &
               (kCGEventFlagMaskControl | kCGEventFlagMaskSecondaryFn)));
  }
  if (down)
    CFRelease(down);
  if (up)
    CFRelease(up);
  return ok;
}
static BOOL checkOverview(CGRect area, NSUInteger screens, NSTask *task, unsigned window) {
  NSMutableArray *services = [NSMutableArray array];
  for (NSString *service in @[ @"com.apple.dock", @"com.apple.WindowManager" ]) {
    NSArray *running = [NSRunningApplication runningApplicationsWithBundleIdentifier:service];
    for (NSRunningApplication *app in running) {
      AXUIElementRef a = AXUIElementCreateApplication(app.processIdentifier);
      AXUIElementSetMessagingTimeout(a, .15);
      [services addObject:CFBridgingRelease(a)];
    }
  }
  NSArray *initial = overviewDisplays(services);
  printf("Overview check: services %lu readable %d visible before %lu flags %llu\n", services.count,
         initial != nil, initial.count, CGEventSourceFlagsState(kCGEventSourceStateCombinedSessionState));
  if (!initial || initial.count || !task.running || !focused(task.processIdentifier, window) ||
      !owns(window, task.processIdentifier) || front() != task.processIdentifier || !overviewShortcut(YES))
    return NO;
  puts("Overview shortcut dispatched");
  BOOL verified = NO;
  @try {
    if (!waitFor(1.6, ^BOOL {
          return overviewDisplays(services).count > 0;
        }))
      return NO;
    tick(.68);
    NSArray *displays = overviewDisplays(services);
    printf("Overview displays %lu expected %lu\n", displays.count, screens);
    for (id display in displays) {
      CGPoint pt;
      if (!elementCenter(display, &pt) || !CGRectContainsPoint(area, pt))
        continue;
      id g = childNamed((__bridge AXUIElementRef)display, @"mc.spaces");
      if (!g)
        continue;
      id row = childNamed((__bridge AXUIElementRef)g, @"mc.spaces.list");
      if (!row)
        continue;
      NSArray *buttons = axChildren((__bridge AXUIElementRef)row);
      printf("Overview test display: %lu thumbnails including the desktop\n", buttons.count);
      CGPoint a, b;
      verified = displays.count == screens && buttons.count == 2 && elementCenter(buttons[0], &a) &&
                 elementCenter(buttons[1], &b) && CGRectContainsPoint(area, a) &&
                 CGRectContainsPoint(area, b) && a.x < b.x;
      break;
    }
  } @finally {
    printf("Overview finished reading: idle %d visible %lu\n", idle(), overviewDisplays(services).count);
    if (idle() && overviewDisplays(services).count) {
      BOOL sent = overviewShortcut(NO);
      printf("Overview Escape sent %d, held flags %llu\n", sent,
             CGEventSourceFlagsState(kCGEventSourceStateCombinedSessionState));
    }
  }
  BOOL dismissed = waitFor(2, ^BOOL {
    NSArray *rows = overviewDisplays(services);
    return rows && !rows.count;
  });
  if (!dismissed && idle() && overviewDisplays(services).count && overviewShortcut(NO)) {
    dismissed = waitFor(1, ^BOOL {
      NSArray *rows = overviewDisplays(services);
      return rows && !rows.count;
    });
  }
  printf("Overview count and positions verified %d dismissed %d\n", verified, dismissed);
  tick(.6);
  return verified && dismissed;
}

// Check for the same two kinds of prompt as the host's AX reader. Require
// positive evidence of the document and of the sheet appearing and leaving.
typedef enum { Unknown, Clear, Asking } Prompt;
static Prompt prompt(NSTask *task, unsigned wid) {
  AXUIElementRef document = (__bridge AXUIElementRef)windows[@(wid)];
  pid_t pid = 0;
  if (!task.running || !document || AXUIElementGetPid(document, &pid) || pid != task.processIdentifier ||
      !owns(wid, pid))
    return Unknown;
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  AXUIElementSetMessagingTimeout(app, .22);
  NSArray *list = attribute(app, kAXWindowsAttribute);
  CFRelease(app);
  if (![list isKindOfClass:NSArray.class])
    return Unknown;
  for (id item in list) {
    AXUIElementRef w = (__bridge AXUIElementRef)item;
    if (!CFEqual(w, document) && ([attribute(w, kAXRoleAttribute) isEqual:(__bridge id)kAXSheetRole] ||
                                  [attribute(w, kAXModalAttribute) boolValue]))
      return Asking;
  }
  NSArray *children = attribute(document, kAXChildrenAttribute);
  if (![children isKindOfClass:NSArray.class])
    return Unknown;
  for (id item in children)
    if ([attribute((__bridge AXUIElementRef)item, kAXRoleAttribute) isEqual:(__bridge id)kAXSheetRole])
      return Asking;
  // A parked window can be missing from AXWindows. Require its exact AX
  // identity, readable children, nonmodal state and live owner in that case.
  if (![list containsObject:windows[@(wid)]]) {
    AXError (*number)(AXUIElementRef, unsigned *) = dlsym(RTLD_DEFAULT, "_AXUIElementGetWindow");
    unsigned n = 0;
    if (!number || number(document, &n) || n != wid ||
        ![attribute(document, kAXRoleAttribute) isEqual:(__bridge id)kAXWindowRole] ||
        ![attribute(document, kAXModalAttribute) isEqual:@NO] || !owns(n, pid))
      return Unknown;
  }
  return Clear;
}

static BOOL sendKey(NSTask *task, unsigned wid, unsigned index) {
  pid_t pid = task.processIdentifier;
  if (!task.running || front() != pid || !focused(pid, wid) || !owns(wid, pid) || !idle())
    return NO;
  double creating = now();
  CGEventRef down = CGEventCreateKeyboardEvent(NULL, 0, true);
  CGEventRef up = CGEventCreateKeyboardEvent(NULL, 0, false);
  double created = now(), posting = created, posted = created;
  BOOL deliver = down && up && task.running && owns(wid, pid) && front() == pid;
  if (deliver) {
    CGEventSetFlags(down, 0);
    CGEventSetFlags(up, 0);
    posting = now();
    CGEventPostToPid(pid, down);
    CGEventPostToPid(pid, up);
    posted = now();
  }
  if (down)
    CFRelease(down);
  if (up)
    CFRelease(up);
  NSPipe *pipe = task.standardOutput;
  int fd = pipe.fileHandleForReading.fileDescriptor;
  KeyReceipt ack = {0};
  struct pollfd item = {fd, POLLIN, 0};
  // The receiver is a separate process. Wait on its pipe directly.
  // Keep servicing WebKit without a synchronous NSApp updateWindows
  // between receipt of the key and observation of its acknowledgement.
  double until = now() + .4;
  while (deliver && !stop && now() < until && poll(&item, 1, 1) == 0)
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
  BOOL done = (item.revents & POLLIN) && read(fd, &ack, sizeof ack) == sizeof ack && ack.window == wid &&
              ack.sequence == index && ack.dispatched >= posting && ack.dispatched <= now();
  double dispatched = ack.dispatched;
  double receivedAt = now();
  if (index == 1 || receivedAt - creating > .015)
    printf("key stages create %.2f verify %.2f post %.2f post-to-dispatch %.2f ack %.2f\n",
           (created - creating) * 1000, (posting - created) * 1000, (posted - posting) * 1000,
           (dispatched - posting) * 1000, (receivedAt - dispatched) * 1000);
  return done;
}
// All five points must hit the same window, including after a resize.
// Use midpoints inset from each corner to avoid the system corner radius.
static BOOL hits(unsigned wid, CGRect rect) {
  double top = NSMaxY(NSScreen.screens.firstObject.frame);
  double x = CGRectGetMinX(rect) + 20, x2 = CGRectGetMaxX(rect) - 20;
  double y = top - CGRectGetMinY(rect) - 20, y2 = top - CGRectGetMaxY(rect) + 20;
  NSPoint points[] = {{CGRectGetMidX(rect), top - CGRectGetMidY(rect)}, {x, y}, {x2, y}, {x, y2}, {x2, y2}};
  for (int i = 0; i < 5; i++)
    if ([NSWindow windowNumberAtPoint:points[i] belowWindowWithWindowNumber:0] != wid)
      return NO;
  return YES;
}

// A persistent, nonactivating sidebar and toolbar. Keeping the controls in
// the group should avoid ordering a new panel on every Space change. Verify
// their hit targets independently from the five targets in the document.
static NSRect appKitFrame(CGRect r) {
  r.origin.y = NSMaxY(NSScreen.screens.firstObject.frame) - CGRectGetMaxY(r);
  return r;
}
// Match MarginPanel when followsDocument is set. AppKit otherwise shifts
// the toolbar below the desktop's menu bar even in a full-screen Space.
@interface DocumentControls : NSPanel
@end
@implementation DocumentControls
- (NSRect)constrainFrameRect:(NSRect)frame toScreen:(NSScreen *)screen {
  return frame;
}
@end
static NSPanel *controls(CGRect frame) {
  NSPanel *p = [[DocumentControls alloc]
      initWithContentRect:appKitFrame(frame)
                styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                  backing:NSBackingStoreBuffered
                    defer:NO];
  p.releasedWhenClosed = NO;
  p.restorable = NO;
  p.hasShadow = NO;
  p.hidesOnDeactivate = NO;
  p.floatingPanel = NO;
  p.animationBehavior = NSWindowAnimationBehaviorNone;
  p.collectionBehavior =
      NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorIgnoresCycle;
  p.level = NSNormalWindowLevel + 1;
  [p setFrame:appKitFrame(frame) display:NO];
  return p;
}
static void reportControl(NSPanel *p, CGRect area) {
  NSRect wanted = appKitFrame(area);
  NSPoint center = NSMakePoint(NSMidX(wanted), NSMidY(wanted));
  NSLog(@"panel %ld visible %d active %d hit %ld spaces %@ frame %@ wanted %@", p.windowNumber, p.visible,
        p.onActiveSpace, [NSWindow windowNumberAtPoint:center belowWindowWithWindowNumber:0],
        on((unsigned)p.windowNumber), NSStringFromRect(p.frame), NSStringFromRect(wanted));
}
static BOOL controlHit(NSPanel *p, CGRect area, Sid parent) {
  NSPoint center =
      NSMakePoint(CGRectGetMidX(area), NSMaxY(NSScreen.screens.firstObject.frame) - CGRectGetMidY(area));
  return p.visible && p.onActiveSpace && !p.ignoresMouseEvents &&
         CGRectEqualToRect(p.frame, appKitFrame(area)) &&
         [on((unsigned)p.windowNumber) isEqual:@[ @(parent) ]] &&
         [NSWindow windowNumberAtPoint:center belowWindowWithWindowNumber:0] == p.windowNumber;
}
#include "GroupInterface.m"

// Reconcile the controls only. Never raise another window to make a
// published selection true. A newer page update or core request wins.
static BOOL rejectSelection(LabInterface *ui, NSInteger sent, MarginPresentations *core,
                            MarginDestination pane, MarginTicket ticket, MarginTicket previous,
                            int index, int width, MarginGuest observed, uint64_t generation) {
  if (!margin_presentations_reject_and_restore(core, pane, ticket, previous, observed, generation) ||
      !ui || ui.sent != sent || ui.width != width || index < 0 || index >= 5 || (ui.removed & (1U << index)))
    return NO;
  [ui select:index width:width started:now()];
  return YES;
}

static BOOL checkRefusal(LabInterface *ui) {
  MarginPresentations *core = margin_presentations_new();
  @try {
    MarginDestination pane = {margin_presentations_open(core), 0};
    MarginGuest a = {10, 20, 30}, b = {11, 21, 31};
    uint64_t generation = margin_presentations_claim(core, pane, a);
    MarginTicket shown = margin_presentations_reserve(core, pane, a);
    if (!generation || !margin_presentations_confirm(core, pane, shown, a))
      return NO;
    [ui select:0 width:260 started:now()];
    if (![ui matches:0])
      return NO;
    MarginTicket pending = margin_presentations_reserve(core, pane, b);
    [ui select:1 width:260 started:now()];
    if (![ui matches:1] ||
        !rejectSelection(ui, ui.sent, core, pane, pending, shown, 0, 260, a, generation) ||
        ![ui matches:0] || margin_presentations_confirm(core, pane, pending, b))
      return NO;
    pending = margin_presentations_reserve(core, pane, b);
    [ui select:1 width:260 started:now()];
    NSInteger sent = ui.sent;
    MarginGuest c = {12, 22, 32};
    MarginTicket newer = margin_presentations_reserve(core, pane, c);
    [ui select:2 width:260 started:now()];
    return !rejectSelection(ui, sent, core, pane, pending, shown, 0, 260, a, generation) &&
           margin_presentations_confirm(core, pane, newer, c) && [ui matches:2];
  } @finally {
    margin_presentations_free(core);
  }
}

static int checkInterface(void) {
  [NSApplication sharedApplication];
  [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
  [NSApp finishLaunching];
  LabInterface *ui = [LabInterface new];
  ui.offscreen = YES;
  @try {
    if (![ui start:CGRectMake(-20000, -20000, 1400, 900)])
      return 21;
    for (int j = 0; j < 10; j++) {
      int i = j % 5;
      [ui select:i width:j < 5 ? 260 : 364 started:now()];
      if (![ui matches:i]) {
        printf("UI check failed at %d, ready %d, drawn %ld of %ld\n", j, ui.ready, ui.drawn, ui.sent);
        return 22;
      }
    }
    if (!checkRefusal(ui))
      return 23;
    puts("Ten interface selections, focus refusal and supersession passed off screen.");
    return 0;
  } @finally {
    [ui finish];
  }
}
static BOOL timedSelections(NSArray<NSNumber *> *times) {
  NSUInteger n = times.count;
  if (!n)
    return NO;
  NSArray<NSNumber *> *sorted = [times sortedArrayUsingSelector:@selector(compare:)];
  double median = (sorted[(n - 1) / 2].doubleValue + sorted[n / 2].doubleValue) / 2;
  NSUInteger slow = 0;
  for (NSNumber *t in times)
    if (t.doubleValue > 99)
      slow++;
  printf("%lu stable selections: median %.2f ms, p95 %.2f ms, worst %.2f ms, above 99 ms %lu\n", n, median,
         sorted[(95 * n - 1) / 100].doubleValue, sorted.lastObject.doubleValue, slow);
  return !slow;
}

// Match Margin's PID, window and launch timestamp with a fresh read. A PID by
// itself is never enough, even though only children of this process can join.
static MarginGuest identity(NSTask *task, unsigned wid) {
  pid_t pid = task.processIdentifier;
  // The fixture children are bare executables. LaunchServices can omit
  // their launch dates, so use the same kernel source as StartTrace.started.
  struct kinfo_proc info = {0};
  size_t size = sizeof(info);
  int mib[] = {CTL_KERN, KERN_PROC, KERN_PROC_PID, pid};
  if (pid <= 0 || !task.running || sysctl(mib, 4, &info, &size, NULL, 0) || size != sizeof(info) ||
      info.kp_proc.p_pid != pid || info.kp_proc.p_starttime.tv_sec <= 0 || !owns(wid, pid))
    return (MarginGuest){0};
  double start = info.kp_proc.p_starttime.tv_sec + info.kp_proc.p_starttime.tv_usec / 1000000.;
  uint64_t launch;
  memcpy(&launch, &start, sizeof(launch));
  return (MarginGuest){launch, (unsigned)pid, wid};
}
static int probe(TestDisplay *d, NSDictionary *before, NSString *name) {
  unsigned ident = d.displayID;
  if (!ident || ident == CGMainDisplayID() ||
      !waitFor(3,
               ^BOOL {
                 return screen(ident) != nil && spaces().count == before.count + 1;
               }) ||
      CGDisplayIsInMirrorSet(ident))
    return 22;
  NSScreen *s = screen(ident);
  tick(.42);
  NSDictionary *map = spaces();
  NSMutableSet *delta = [NSMutableSet setWithArray:map.allKeys];
  [delta minusSet:[NSSet setWithArray:before.allKeys]];
  if (delta.count != 1 || !NSScreen.screensHaveSeparateSpaces)
    return 23;
  NSString *key = delta.anyObject;
  Sid desk = current(key);
  if (!desk || [map[key][@"Spaces"] count] != 1 || [map[key][@"Current Space"][@"type"] intValue] != 0)
    return 24;
  CGRect area = CGDisplayBounds(ident);
  if (area.size.width != 1400 || area.size.height != 900 ||
      CGRectIntersectsRect(area, CGDisplayBounds(CGMainDisplayID())))
    return 25;
  printf("Isolated test display (%u), bounds %s, new desktop %llu\n", ident,
         NSStringFromRect(area).UTF8String, desk);
  // Match the signed host's base during live resize. Preserve the
  // original geometry for the independent recovery and exit controls.
  // (MARGIN_LAB_BASE1: Margin's own base width, 1, for --group-side's split.)
  const CGFloat baseWidth = getenv("MARGIN_LAB_DRAG") || getenv("MARGIN_LAB_BASE1") ? 1 : 48;
  int step = 0;
  NSMutableArray<NSTask *> *tasks = [NSMutableArray array];
  NSMutableArray<NSString *> *ch = [NSMutableArray array];
  NSMutableArray<NSDictionary *> *origins = [NSMutableArray array];
  NSMutableArray<NSNumber *> *ids = [NSMutableArray array], *ts = [NSMutableArray array];
  NSMutableArray<NSWindow *> *shells = [NSMutableArray array];
  BOOL crash = getenv("MARGIN_LAB_OWNER") != NULL;
  BOOL interactive = getenv("MARGIN_LAB_INTERRUPTED") != NULL;
  BOOL returning = getenv("MARGIN_LAB_RETURN") != NULL;
  LabInterface *ui = getenv("MARGIN_LAB_INTERFACE") ? [LabInterface new] : nil;
  const int top = ui ? 40 : 42;
  // Only the new interface case varies timing. Other cases retain their
  // original delays as a control. Check the actual layout for three successive
  // intervals, at most during a bounded operation. No idle work.
  BOOL (^settled)(double, BOOL (^)(void)) = ^BOOL(double baseline, BOOL (^ready)(void)) {
    if (!ui) {
      tick(baseline);
      return YES;
    }
    double until = now() + 2;
    for (int n = 0; now() < until && safe(before, key, ident);) {
      n = ready() ? n + 1 : 0;
      if (n == 4)
        return YES;
      tick(1.0 / 60);
    }
    return NO;
  };
  NSTask *owner = [NSTask new];
  NSString *record =
      [name.stringByDeletingLastPathComponent stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
  NSWindow *host = window(s);
  [shells addObject:host];
  host.minFullScreenContentSize = NSMakeSize(baseWidth, 32);
  // (--group-side with MARGIN_LAB_SIDE_FLEX: no upper bound, as Margin's own window has none: MarginWindow.swift.)
  if (!getenv("MARGIN_LAB_DRAG") && !getenv("MARGIN_LAB_SIDE_FLEX"))
    host.maxFullScreenContentSize = NSMakeSize(baseWidth, 900);
#define SAFE (safe(before, key, ident))
#define GUARD(cond)                                                                                          \
  do {                                                                                                       \
    if (!(cond)) {                                                                                           \
      printf("stopped at line %d\n", __LINE__);                                                              \
      return __LINE__ % 200 + 30;                                                                            \
    }                                                                                                        \
  } while (0)
  void *lib = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LOCAL | RTLD_LAZY);
  void (*gap)(unsigned, Sid, CGSize) = dlsym(lib, "SLSSpaceSetInterTileSpacing");
  void (*divide)(unsigned, Sid, Sid, Sid, CGPoint, Sid) = dlsym(lib, "SLSSpaceMoveSpacersToPoint");
  SEL bg = NSSelectorFromString(@"_enterFullScreenModeForRestoration");
  Method method = class_getInstanceMethod(NSWindow.class, bg);
  GUARD(method && !strcmp(method_getTypeEncoding(method), "v16@0:8") && gap && divide && setVals && SAFE);
  void (*restore)(id, SEL) = (void *)method_getImplementation(method);
  NSMutableDictionary<NSNumber *, NSString *> *labels = [NSMutableDictionary dictionary];
  NSMutableDictionary<NSNumber *, NSDictionary *> *records = [NSMutableDictionary dictionary];
  void (^remember)(Sid, unsigned, pid_t) = ^(Sid tile, unsigned wid, pid_t pid) {
    NSDictionary *live = val(tile);
    if ([live[@"TileWindowID"] isEqual:@(wid)] && owns(wid, pid) &&
        [labels[@(tile)] isEqual:[live[@"uuid"] description]])
      records[@(tile)] = [live dictionaryWithValuesForKeys:@[ @"appName", @"TileWindowID", @"uuid" ]];
  };
  BOOL (^placeholder)(unsigned, Sid, NSString *, Sid) = ^BOOL(unsigned wid, Sid tile, NSString *uuid, Sid space) {
    return verifiedPlaceholder(wid, tile, uuid, space, records[@(tile)]);
  };
  CFStringRef (*readName)(unsigned, Sid) = dlsym(lib, "SLSSpaceCopyName");
  Sid (*byName)(unsigned, CFStringRef) = dlsym(lib, "SLSSpaceWithName");
  SEL replaceS = NSSelectorFromString(@"_enterFullScreenModeOnTileSpaceWithName:");
  Method replaceM = class_getInstanceMethod(NSWindow.class, replaceS);
  GUARD(replaceM && !strcmp(method_getTypeEncoding(replaceM), "B24@0:8@16") && byName && readName);
  BOOL (*replace)(id, SEL, id) = (void *)method_getImplementation(replaceM);
  __block MarginPresentations *core = margin_presentations_new();
  __block MarginDestination pane = {margin_presentations_open(core), 0};
  MarginDestination otherPane = {margin_presentations_open(core), 0};
  MarginGuest guests[5] = {0};
  uint64_t claims[5] = {0};
  unsigned crashedShell = 0;
  Sid crashedBase = 0;
  @try {
    GUARD(pane.lifetime && otherPane.lifetime);
    GUARD(host.screen == screen(ident) && SAFE);
    unsigned shell;
    pid_t ownerPID;
    if (crash) {
      owner.executableURL = [NSURL fileURLWithPath:name];
      owner.arguments = @[ @"--owner", @(ident).stringValue, @(getpid()).stringValue, record ];
      GUARD([owner launchAndReturnError:NULL] && waitFor(4, ^BOOL {
              return [[NSFileManager defaultManager] fileExistsAtPath:record];
            }));
      shell = [[[NSDictionary dictionaryWithContentsOfFile:record] objectForKey:@"window"] unsignedIntValue];
      ownerPID = owner.processIdentifier;
      GUARD(owner.running && owns(shell, ownerPID));
    } else {
      [host orderFrontRegardless];
      tick(.1);
      [host toggleFullScreen:nil];
      tick(1);
      shell = host.windowNumber;
      ownerPID = getpid();
    }
    Sid dst = isFull(key, shell, ownerPID);
    GUARD(dst && current(key) == dst && readTiles(dst).count == 1 && SAFE);
    // Keep the independent frame and input expectations below. Only the
    // writes use the shared layout. Never accumulate a prior reservation.
    BOOL (^plan)(int, int, MarginGroupLayout *) = ^BOOL(int left, int guests, MarginGroupLayout *out) {
      MarginRect display = {area.origin.x, area.origin.y, area.size.width, area.size.height};
      MarginRect page = {display.x + left, display.y + top, display.width - left - 8, display.height - top - 8};
      MarginPlacement placement = {page, display, display};
      return guests > 0 && guests <= 5 && margin_layout_group(&placement, guests, baseWidth, out);
    };
    void (^apply)(MarginGroupLayout, BOOL) = ^(MarginGroupLayout layout, BOOL guestFirst) {
      MarginEdges e = layout.reserved;
      // Only a leading shell can supply the inset with the divider.
      // After removal the guest leads and needs the explicit reservation.
      reserve(cid, dst, 15, !guestFirst && baseWidth == 1 ? 0 : e.left, e.right, e.top, e.bottom);
    };
    void (^position)(MarginGroupLayout, BOOL) = ^(MarginGroupLayout layout, BOOL guestFirst) {
      CGFloat x = guestFirst ? layout.guest_first_x : layout.base_first_x;
      divide(cid, dst, 1, 0, CGPointMake(x, area.origin.y), 1);
    };
    Sid base = [readTiles(dst).firstObject unsignedLongLongValue];
    GUARD(matches(shell, base, dst, ownerPID));
    labels[@(dst)] = [val(dst)[@"uuid"] description];
    labels[@(base)] = [val(base)[@"uuid"] description];
    remember(base, shell, ownerPID);
    printf("owner limits %s\n", [val(base)[@"SizeConstraints"] description].UTF8String);
    if (!crash)
      setVals(cid, dst, (__bridge CFDictionaryRef) @{@"Max Tile Config" : @{@"Width" : @6, @"Height" : @1}});
    GUARD(settled(.12, ^BOOL {
      return [val(dst)[@"TileLayoutManager"][@"Max Tile Config"][@"Width"] intValue] == 6;
    }));
    GUARD([val(dst)[@"TileLayoutManager"][@"Max Tile Config"][@"Width"] intValue] == 6);
    for (int i = 0; i < 5; i++) {
      GUARD(SAFE && current(key) == dst && matches(shell, base, dst, ownerPID));
      double admission = now();
      show(cid, (__bridge CFStringRef)key, desk);
      GUARD(settled(.32, ^BOOL {
        return current(key) == desk;
      }));
      GUARD(current(key) == desk && SAFE);
      NSString *path =
          [name.stringByDeletingLastPathComponent stringByAppendingPathComponent:NSUUID.UUID.UUIDString];
      NSTask *p = [NSTask new];
      p.standardOutput = [NSPipe pipe];
      [tasks addObject:p];
      [ch addObject:path];
      p.executableURL = [NSURL fileURLWithPath:name];
      if (i == 2 && getenv("MARGIN_LAB_ABRUPT")) {
        NSMutableDictionary *env = [NSProcessInfo.processInfo.environment mutableCopy];
        [env removeObjectForKey:@"MARGIN_LAB_ABRUPT"];
        p.environment = env;
      }
      p.arguments = @[ @"--child", @(ident).stringValue, @(getpid()).stringValue, path ];
      GUARD([p launchAndReturnError:nil] && trigger(path, @"-0-go"));
      NSString *file = [path stringByAppendingString:@"-0"];
      GUARD(waitFor(2, ^BOOL {
        return [[NSFileManager defaultManager] fileExistsAtPath:file];
      }));
      [origins addObject:[NSDictionary dictionaryWithContentsOfFile:file]];
      unsigned wid =
          [[[NSDictionary dictionaryWithContentsOfFile:file] objectForKey:@"window"] unsignedIntValue];
      GUARD(wid && p.running && waitFor(2, ^BOOL {
              return isFull(key, wid, p.processIdentifier) > 0;
            }));
      GUARD(settled(.83, ^BOOL {
        return p.running && isFull(key, wid, p.processIdentifier) == current(key) &&
               [NSFileManager.defaultManager fileExistsAtPath:[file stringByAppendingString:@"-entered"]];
      }));
      double entered = now();
      Sid source = isFull(key, wid, p.processIdentifier);
      GUARD(SAFE && source && source != dst && current(key) == source && readTiles(source).count == 1);
      Sid tile = [readTiles(source).firstObject unsignedLongLongValue];
      GUARD(matches(wid, tile, source, p.processIdentifier) && matches(shell, base, dst, ownerPID));
      labels[@(source)] = [val(source)[@"uuid"] description];
      labels[@(tile)] = [val(tile)[@"uuid"] description];
      GUARD(labels[@(source)] && labels[@(tile)]);
      remember(tile, wid, p.processIdentifier);
      [ids addObject:@(wid)];
      [ts addObject:@(tile)];
      guests[i] = identity(p, wid);
      claims[i] = margin_presentations_claim(core, pane, guests[i]);
      GUARD(claims[i] && !margin_presentations_reserve(core, otherPane, guests[i]).request);
      {
        NSWindow *anchor = window(s);
        anchor.ignoresMouseEvents = NO;
        anchor.opaque = YES;
        anchor.backgroundColor = NSColor.windowBackgroundColor;
        [shells addObject:anchor];
        SEL join = NSSelectorFromString(@"_joinTiledFullScreenSpace:usingPosition:");
        Method meth = class_getInstanceMethod(NSWindow.class, join);
        GUARD(anchor.screen == screen(ident) && meth &&
              !strcmp(method_getTypeEncoding(meth), "B32@0:8Q16Q24"));
        BOOL (*enter)(id, SEL, Sid, Sid) = (void *)method_getImplementation(meth);
        GUARD(enter(anchor, join, source, 2));
        GUARD(settled(.98, ^BOOL {
          NSArray *pair = readTiles(source);
          CGRect document, companion;
          return pair.count == 2 && current(key) == source &&
                 matches(wid, tile, source, p.processIdentifier) &&
                 matches(anchor.windowNumber, [pair.firstObject unsignedLongLongValue], source, getpid()) &&
                 !bounds(cid, wid, &document) && !bounds(cid, (unsigned)anchor.windowNumber, &companion) &&
                 CGRectContainsRect(area, document) && CGRectContainsRect(area, companion) &&
                 !CGRectIntersectsRect(document, companion) && !CGRectIsEmpty(document) &&
                 !CGRectIsEmpty(companion);
        }));
        GUARD(SAFE && readTiles(source).count == 2 && matches(wid, tile, source, p.processIdentifier) &&
              matches(anchor.windowNumber, [readTiles(source).firstObject unsignedLongLongValue], source,
                      getpid()));
      }
      show(cid, (__bridge CFStringRef)key, dst);
      GUARD(settled(.41, ^BOOL {
        return current(key) == dst && matches(shell, base, dst, ownerPID);
      }));
      GUARD(SAFE && current(key) == dst && matches(wid, tile, source, p.processIdentifier) &&
            matches(shell, base, dst, ownerPID) && readTiles(dst).count == (NSUInteger)i + 1);
      moveTile(cid, tile, dst, 1);
      GUARD(settled(.2, ^BOOL {
        return current(key) == dst && readTiles(source).count == 1 &&
               matches(wid, tile, dst, p.processIdentifier);
      }));
      GUARD(SAFE && matches(wid, tile, dst, p.processIdentifier) && matches(shell, base, dst, ownerPID));
      MarginGroupLayout admittedLayout;
      GUARD(plan(260, i + 1, &admittedLayout));
      gap(cid, dst, CGSizeMake(admittedLayout.spacing, 0));
      apply(admittedLayout, NO);
      position(admittedLayout, NO);
      GUARD(settled(.21, ^BOOL {
        CGRect placed;
        return !bounds(cid, wid, &placed) && matches(wid, tile, dst, p.processIdentifier) &&
               CGRectEqualToRect(placed,
                                 CGRectMake(area.origin.x + 260, area.origin.y + top, 1132, 892 - top));
      }));
      frame("placed", wid);
      {
        NSWindow *anchor = shells.lastObject;
        GUARD(readTiles(source).count == 1 &&
              matches(anchor.windowNumber, [readTiles(source).firstObject unsignedLongLongValue], source,
                      getpid()));
        [anchor close];
        [shells removeLastObject];
        GUARD(settled(.56, ^BOOL {
          return groupRestored(spaces()[key], desk, dst);
        }));
        printf("admitted %d in %.2f ms, including %.2f ms to enter full screen\n", i,
               (now() - admission) * 1000, (entered - admission) * 1000);
        GUARD(groupRestored(spaces()[key], desk, dst));
      }
    }
    printf("setup %lu tiles, %lu total Spaces on test display\n", readTiles(dst).count,
           [spaces()[key][@"Spaces"] count]);
    GUARD(SAFE && current(key) == dst && matches(shell, base, dst, ownerPID));
    // --group-side: can two guests be visible side by side, each its own tile at its own width (a split's panes as
    // full-screen tiles, none with a toolbar)? Only the divider next to the base was known to move a guest. Tried here,
    // each step read back from the window server: the first guest's tile sized by SLSTileSpaceMoveSpacersForSize, a
    // positive gap, and the divider call with other spacer arguments. Then the group's own layout is put back and
    // checked before the run goes on as --group does, to its verified removal.
    if (getenv("MARGIN_LAB_SIDE") && !getenv("MARGIN_LAB_SPLIT") && !getenv("MARGIN_LAB_MULTI")) {
      NSArray *order = readTiles(dst);
      GUARD(order.count == 6);
      __block unsigned w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0;
      for (int k = 1; k < 6; k++)
        for (int i = 0; i < 5; i++)
          if (ts[i].unsignedLongLongValue == [order[k] unsignedLongLongValue])
          {
            unsigned w = ids[i].unsignedIntValue;
            if (k == 1) w1 = w; else if (k == 2) w2 = w; else if (k == 3) w3 = w; else if (k == 4) w4 = w; else w5 = w;
          }
      GUARD(w1 && w2 && w5);
      unsigned (^win)(int) = ^unsigned(int k) { return k == 1 ? w1 : k == 2 ? w2 : k == 3 ? w3 : k == 4 ? w4 : w5; };
      CGRect expected = CGRectMake(area.origin.x + 260, area.origin.y + top, 1132, 892 - top);
      void (^report)(const char *) = ^(const char *label) {
        NSMutableString *line = [NSMutableString stringWithFormat:@"side %s: tiles %lu;", label, (unsigned long)readTiles(dst).count];
        CGRect hb = CGRectNull;
        [line appendFormat:@" base %@%@", bounds(cid, shell, &hb) ? @"?" : NSStringFromRect(hb), [readTiles(dst) containsObject:order[0]] ? @"" : @" (out)"];
        for (int k = 1; k < 6; k++) {
          CGRect r = CGRectNull;
          int e = bounds(cid, win(k), &r);
          [line appendFormat:@" g%d %@%@", k, e ? @"?" : NSStringFromRect(r), [readTiles(dst) containsObject:order[k]] ? @"" : @" (out)"];
        }
        NSDictionary *m = val(dst)[@"TileLayoutManager"];
        [line appendFormat:@" | spacing %@ layout %@ reserved %@", m[@"Inter-Tile Spacing"], m[@"Layout Rect"], m[@"ReservedArea"]];
        puts(line.UTF8String);
      };
      void (^dump)(const char *) = ^(const char *label) {
        NSDictionary *m = val(dst)[@"TileLayoutManager"];
        printf("side %s manager: %s\n", label, [[m description] stringByReplacingOccurrencesOfString:@"\n" withString:@" "].UTF8String);
      };
      dump("start");
      report("start");
      const CGFloat half = (1132 - 8) / 2;
      CGPoint middle = CGPointMake(area.origin.x + 260 + half, area.origin.y);
      BOOL kept = YES;
      GUARD(SAFE && current(key) == dst);
      gap(cid, dst, CGSizeMake(8, 0));
      tick(.6);
      report("1 gap 8");
      kept = readTiles(dst).count == 6;
      if (kept && SAFE) {
        divide(cid, dst, 2, 0, middle, 1);
        tick(.6);
        report("2 divider (2, 0) at the middle");
        dump("2");
        kept = readTiles(dst).count == 6;
      }
      if (kept && SAFE) {
        divide(cid, dst, 3, 0, CGPointMake(area.origin.x + 1392, area.origin.y), 1);
        tick(.6);
        report("3 divider (3, 0) at the page's right");
        kept = readTiles(dst).count == 6;
      }
      // Back: the second divider to the page's right first, then the group's own gap, reservation and divider.
      divide(cid, dst, 2, 0, CGPointMake(area.origin.x + 1392, area.origin.y), 1);
      tick(.4);
      report("4 divider (2, 0) at the page's right");
      MarginGroupLayout back;
      GUARD(plan(260, 5, &back));
      gap(cid, dst, CGSizeMake(back.spacing, 0));
      apply(back, NO);
      position(back, NO);
      BOOL restored = waitFor(2, ^BOOL {
        CGRect a, b;
        return !bounds(cid, w1, &a) && !bounds(cid, w2, &b) && CGRectEqualToRect(a, expected) &&
               CGRectEqualToRect(b, expected);
      });
      report("5 restored");
      dump("5");
      printf("side kept all tiles %d, restored %d\n", kept, restored);
      GUARD(restored && SAFE && current(key) == dst && readTiles(dst).count == 6);
    }
    // --group-side with MARGIN_LAB_MULTI: a split of three and four full-screen panes, each laid out at index 1 in
    // turn (WindowServer lays out only tiles 0 and 1; the rest keep their rects). The base keeps its width: the divider
    // stays at the page's left and a pane's own left edge comes from the gap, the room the gap takes from every tile
    // given back by the right reservation (negative past the display), so no relayout on the way asks a tile below its
    // minimum. The guests not shown are laid out past the display's right edge. Read back from the window server at
    // every step; five hit points on each pane with no app put in front; the gaps' owner; the dividers dragged.
    if (getenv("MARGIN_LAB_MULTI")) {
      NSArray *order0 = readTiles(dst);
      GUARD(order0.count == 6);
      const int n = 6;
      const CGFloat D = area.size.width, X = area.origin.x, Y = area.origin.y, H = area.size.height;
      const CGFloat x0 = X + 260, width = D - 260 - 8, gapW = 8;
      CGRect full = CGRectMake(x0, Y + top, width, H - top - 8);
      const CGFloat f0 = 260 + baseWidth;  // the base's width: the divider just past the page's left
      __block CGFloat sNow = -baseWidth, rNow = NAN;
      // (Heap arrays: a block can't capture a C array.)
      int slots[5]; Sid *tl = calloc(5, sizeof(Sid)); unsigned *wl = calloc(5, sizeof(unsigned)); pid_t *pl = calloc(5, sizeof(pid_t));
      for (int k = 0; k < 5; k++) {
        slots[k] = -1;
        for (int i = 0; i < 5; i++) if (ts[i].unsignedLongLongValue == [order0[k + 1] unsignedLongLongValue]) slots[k] = i;
        GUARD(slots[k] >= 0);
        tl[k] = ts[slots[k]].unsignedLongLongValue; wl[k] = ids[slots[k]].unsignedIntValue; pl[k] = tasks[slots[k]].processIdentifier;
      }
      // (k = 0…4: the guests by their place in the group at the start; panes are taken from the front.)
      BOOL (^lay)(int, CGRect) = ^BOOL(int k, CGRect r) {
        Sid tile = tl[k];
        if (![readTiles(dst)[1] isEqual:@(tile)]) moveTile(cid, tile, dst, 1);
        CGFloat s = r.origin.x - (X + f0);
        CGFloat R = D - s * (n - 1) - f0 - r.size.width;
        CGFloat T = r.origin.y - Y, B = Y + H - CGRectGetMaxY(r);
        if (isnan(rNow)) rNow = val(dst)[@"TileLayoutManager"][@"ReservedArea"][@"Right"] ? [val(dst)[@"TileLayoutManager"][@"ReservedArea"][@"Right"] doubleValue] : 0;
        // (Whichever write first leaves the most room for tile 1 in between.)
        CGFloat reservationFirst = (s - sNow) * (n - 1), spacingFirst = R - rNow;
        if (reservationFirst >= spacingFirst) {
          reserve(cid, dst, 15, 0, R, T, B);
          gap(cid, dst, CGSizeMake(s, 0));
        } else {
          gap(cid, dst, CGSizeMake(s, 0));
          reserve(cid, dst, 15, 0, R, T, B);
        }
        divide(cid, dst, 1, 0, CGPointMake(X + f0, Y), 1);
        sNow = s; rNow = R;
        if (getenv("MARGIN_LAB_NOWAIT_ONCE")) return YES;
        return waitFor(.5, ^BOOL { CGRect a; return !bounds(cid, wl[k], &a) && CGRectEqualToRect(a, r); });
      };
      CGRect *want = calloc(5, sizeof(CGRect));
      for (int k = 0; k < 5; k++) want[k] = full;
      void (^report)(const char *, int) = ^(const char *label, int panes) {
        NSMutableString *line = [NSMutableString stringWithFormat:@"multi %s: tiles %lu;", label, (unsigned long)readTiles(dst).count];
        CGRect hb = CGRectNull; bounds(cid, shell, &hb);
        [line appendFormat:@" base %@;", NSStringFromRect(hb)];
        for (int k = 0; k < 5; k++) {
          CGRect a = CGRectNull; bounds(cid, wl[k], &a);
          BOOL in = [readTiles(dst) containsObject:@(tl[k])];
          [line appendFormat:@" g%d %@%@%@", k, in ? @"" : @"(out) ", NSStringFromRect(a), CGRectEqualToRect(a, want[k]) ? @"" : @" (!)"];
          if (k < panes) [line appendFormat:@" hits %d", hits(wl[k], want[k])];
          [line appendString:@";"];
        }
        puts(line.UTF8String);
      };
      // Every tile of the group in order, each with its window (for a step that loses one).
      void (^tileList)(const char *) = ^(const char *label) {
        NSMutableString *line = [NSMutableString stringWithFormat:@"multi tiles %s:", label];
        for (NSNumber *t in readTiles(dst)) {
          NSDictionary *v = val(t.unsignedLongLongValue);
          CGRect a = CGRectNull;
          unsigned w = [v[@"TileWindowID"] unsignedIntValue];
          if (w) bounds(cid, w, &a);
          [line appendFormat:@" %@(w%u %@ %@)", t, w, v[@"TileType"] ?: @"?", NSStringFromRect(a)];
        }
        puts(line.UTF8String);
      };
      // The owner of a gap's middle (a window number): none of the guests is the wanted answer.
      void (^gapOwner)(CGRect) = ^(CGRect g) {
        double topY = NSMaxY(NSScreen.screens.firstObject.frame);
        NSInteger w = [NSWindow windowNumberAtPoint:NSMakePoint(CGRectGetMidX(g), topY - CGRectGetMidY(g)) belowWindowWithWindowNumber:0];
        BOOL guest = NO;
        for (int k = 0; k < 5; k++) if ((NSInteger)wl[k] == w) guest = YES;
        printf("multi gap %s: window %ld%s\n", NSStringFromRect(g).UTF8String, (long)w, guest ? " (a guest)" : w == shell ? " (the base)" : "");
      };
      report("start", 0);
      // M0: a guest's TileRect written by Margin (not its owner): expected ignored.
      {
        NSDictionary *rect = @{@"X" : @(x0 + 100), @"Y" : @(Y + top), @"Width" : @(500), @"Height" : @(full.size.height)};
        setVals(cid, tl[2], (__bridge CFDictionaryRef) @{@"TileRect" : rect});
        tick(.4);
        CGRect a = CGRectNull; bounds(cid, wl[2], &a);
        printf("multi M0 TileRect written on g2 (index 3): window %s, tile %s\n", NSStringFromRect(a).UTF8String,
               [[val(tl[2])[@"TileRect"] description] stringByReplacingOccurrencesOfString:@"\n" withString:@" "].UTF8String);
      }
      // M1: the guests not shown (g3, g4) past the display's right edge.
      double t0 = now();
      for (int k = 4; k >= 3; k--) {
        want[k] = CGRectMake(X + D + 40, full.origin.y, width, full.size.height);
        printf("multi M1 g%d off the display %d\n", k, lay(k, want[k]));
      }
      printf("multi M1 took %.1f ms\n", (now() - t0) * 1000);
      report("M1 two guests off the display", 0);
      GUARD(SAFE && readTiles(dst).count == 6);
      // M2: three panes, right to left.
      const CGFloat w3 = floor((width - 2 * gapW) / 3);
      CGRect p3[3] = {CGRectMake(x0, full.origin.y, w3, full.size.height),
                      CGRectMake(x0 + w3 + gapW, full.origin.y, w3, full.size.height),
                      CGRectMake(x0 + 2 * (w3 + gapW), full.origin.y, width - 2 * (w3 + gapW), full.size.height)};
      t0 = now();
      for (int k = 2; k >= 0; k--) { want[k] = p3[k]; printf("multi M2 pane %d laid %d\n", k, lay(k, p3[k])); }
      printf("multi M2 three panes in %.1f ms\n", (now() - t0) * 1000);
      tick(.3);
      report("M2 three panes, no app put in front", 3);
      gapOwner(CGRectMake(x0 + w3, full.origin.y, gapW, full.size.height));
      gapOwner(CGRectMake(x0 + 2 * w3 + gapW, full.origin.y, gapW, full.size.height));
      GUARD(SAFE && readTiles(dst).count == 6);
      for (int k = 2; k >= 0; k--) { selectGuest(pl[k]); tick(.3); }
      tick(2);
      report("M3 each app put in front, then 2 s", 3);
      // M4: the divider between panes 0 and 1 dragged 120 pt left in 30 steps (pane 1 then pane 0 each step).
      double worst = 0, sum = 0; int fails = 0; CGFloat baseDrift = 0;
      for (int step = 1; step <= 30; step++) {
        CGFloat d = -4 * step;
        CGRect a = p3[0], b = p3[1];
        a.size.width += d; b.origin.x += d; b.size.width -= d;
        double s0 = now();
        want[1] = b; want[0] = a;
        BOOL okB = lay(1, b), okA = lay(0, a), ok = okB && okA;
        double el = (now() - s0) * 1000;
        worst = MAX(worst, el); sum += el; fails += !ok;
        CGRect hb; if (!bounds(cid, shell, &hb)) baseDrift = MAX(baseDrift, fabs(hb.size.width - f0));
      }
      printf("multi M4 divider 0|1 dragged: 30 steps, mean %.1f ms, worst %.1f ms, %d missed, base width off by %.0f at most\n", sum / 30, worst, fails, baseDrift);
      report("M4 after the drag", 3);
      // M5: the divider between panes 1 and 2 dragged 90 pt right in 30 steps (pane 2 then pane 1).
      worst = 0; sum = 0; fails = 0; baseDrift = 0;
      CGRect b0 = want[1], c0 = p3[2];
      for (int step = 1; step <= 30; step++) {
        CGFloat d = 3 * step;
        CGRect b = b0, c = c0;
        b.size.width += d; c.origin.x += d; c.size.width -= d;
        double s0 = now();
        want[2] = c; want[1] = b;
        BOOL okC = lay(2, c), okB = lay(1, b), ok = okC && okB;
        double el = (now() - s0) * 1000;
        worst = MAX(worst, el); sum += el; fails += !ok;
        CGRect hb; if (!bounds(cid, shell, &hb)) baseDrift = MAX(baseDrift, fabs(hb.size.width - f0));
      }
      printf("multi M5 divider 1|2 dragged: 30 steps, mean %.1f ms, worst %.1f ms, %d missed, base width off by %.0f at most\n", sum / 30, worst, fails, baseDrift);
      // M5b: the same divider back, both panes' writes sent before waiting for either (pipelined), per-step times kept.
      {
        double times[30]; int missed = 0;
        CGRect b1 = want[1], c1 = want[2];
        for (int step = 1; step <= 30; step++) {
          CGFloat d = -3 * step;
          CGRect b = b1, c = c1;
          b.size.width += d; c.origin.x += d; c.size.width -= d;
          double s0 = now();
          want[2] = c; want[1] = b;
          setenv("MARGIN_LAB_NOWAIT_ONCE", "1", 1);
          lay(2, c); lay(1, b);
          unsetenv("MARGIN_LAB_NOWAIT_ONCE");
          BOOL ok = waitFor(.5, ^BOOL { CGRect x, y; return !bounds(cid, wl[2], &x) && !bounds(cid, wl[1], &y) &&
                                         CGRectEqualToRect(x, c) && CGRectEqualToRect(y, b); });
          times[step - 1] = (now() - s0) * 1000; missed += !ok;
        }
        double sorted[30]; memcpy(sorted, times, sizeof sorted);
        qsort_b(sorted, 30, sizeof(double), ^int(const void *x, const void *y) { double d = *(const double *)x - *(const double *)y; return d < 0 ? -1 : d > 0; });
        double total = 0; for (int i = 0; i < 30; i++) total += times[i];
        printf("multi M5b pipelined: mean %.1f ms, median %.1f, p95 %.1f, worst %.1f, %d missed\n", total / 30, sorted[15], sorted[28], sorted[29], missed);
      }
      tick(.5);
      report("M5 after the drag", 3);
      GUARD(SAFE && readTiles(dst).count == 6);
      // M6: four panes (g3 brought in from past the display).
      const CGFloat w4 = floor((width - 3 * gapW) / 4);
      t0 = now();
      for (int k = 3; k >= 0; k--) {
        want[k] = CGRectMake(x0 + k * (w4 + gapW), full.origin.y, k == 3 ? width - 3 * (w4 + gapW) : w4, full.size.height);
        lay(k, want[k]);
      }
      printf("multi M6 four panes in %.1f ms\n", (now() - t0) * 1000);
      selectGuest(pl[3]); tick(.5);
      report("M6 four panes", 4);
      GUARD(SAFE && readTiles(dst).count == 6);
      // M7: stacked, pane 0 on top, pane 1 below (g2, g3 past the display), then g4 laid on the whole height past the
      // display last, to give the base its height back.
      // (Margin's panel is a child window of its base, at the display's frame (MarginWindowController.attachPanel): one
      // here too, to see whether it moves as the base takes a stacked pane's height.)
      NSPanel *child = [[NSPanel alloc] initWithContentRect:s.frame styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                                                    backing:NSBackingStoreBuffered defer:NO];
      child.releasedWhenClosed = NO;
      child.opaque = NO;
      child.backgroundColor = NSColor.clearColor;
      child.ignoresMouseEvents = YES;
      child.level = host.level;
      [child setFrame:s.frame display:NO];
      [host addChildWindow:child ordered:NSWindowAbove];
      tick(.3);
      void (^childAt)(const char *) = ^(const char *label) {
        CGRect a = CGRectNull; bounds(cid, (unsigned)child.windowNumber, &a);
        printf("multi M7 child of the base %s: server %s, AppKit %s, its Space the group %d\n", label, NSStringFromRect(a).UTF8String,
               NSStringFromRect(child.frame).UTF8String, [on((unsigned)child.windowNumber) containsObject:@(dst)]);
      };
      childAt("before");
      for (int k = 3; k >= 2; k--) { want[k] = CGRectMake(X + D + 40, full.origin.y, width, full.size.height); lay(k, want[k]); }
      const CGFloat hh = floor((full.size.height - gapW) / 2);
      want[1] = CGRectMake(x0, full.origin.y + hh + gapW, width, full.size.height - hh - gapW);
      want[0] = CGRectMake(x0, full.origin.y, width, hh);
      lay(1, want[1]);
      lay(0, want[0]);
      report("M7 stacked, before the filler", 2);
      tileList("stacked");
      tick(.3);
      childAt("with the base at a stacked pane's height");
      lay(4, want[4]);
      tick(.3);
      report("M7 stacked, a guest past the display laid last", 2);
      childAt("after the filler");
      [host removeChildWindow:child];
      [child close];
      gapOwner(CGRectMake(x0, full.origin.y + hh, width, gapW));
      GUARD(SAFE && readTiles(dst).count == 6);
      // M9 (MARGIN_LAB_TWIN): a second window of g0's app admitted as its own tile (as the guests were: its own
      // full-screen Space, a companion joined there, moved to index 1), then g0 and its twin side by side. The run
      // stops after it (the test display's removal takes the extra tile with it).
      if (getenv("MARGIN_LAB_TWIN")) {
        // (First g0 on the whole page at index 1, its gap small: a seventh tile then takes only that gap from tile 1.)
        want[0] = full;
        printf("multi M9 g0 on the whole page first %d\n", lay(0, full));
        setVals(cid, dst, (__bridge CFDictionaryRef) @{@"Max Tile Config" : @{@"Width" : @7, @"Height" : @1}});
        GUARD(waitFor(1, ^BOOL { return [val(dst)[@"TileLayoutManager"][@"Max Tile Config"][@"Width"] intValue] == 7; }));
        show(cid, (__bridge CFStringRef)key, desk);
        GUARD(waitFor(1.5, ^BOOL { return current(key) == desk; }));
        tick(.3);
        NSString *cpath = ch[slots[0]];
        GUARD([@"" writeToFile:[cpath stringByAppendingString:@"-1-go"] atomically:YES encoding:NSUTF8StringEncoding error:nil]);
        NSString *file2 = [cpath stringByAppendingString:@"-1"];
        GUARD(waitFor(2, ^BOOL { return [NSFileManager.defaultManager fileExistsAtPath:file2]; }));
        unsigned w2 = [[[NSDictionary dictionaryWithContentsOfFile:file2] objectForKey:@"window"] unsignedIntValue];
        pid_t p0 = pl[0];
        GUARD(w2 && waitFor(3, ^BOOL { return isFull(key, w2, p0) > 0; }));
        GUARD(waitFor(3, ^BOOL { Sid sp = isFull(key, w2, p0); return sp && current(key) == sp; }));
        tick(.9);
        Sid source = isFull(key, w2, p0);
        printf("multi M9 twin window %u of pid %d in its own Space %llu (current %llu), tiles there %lu\n", w2, p0, source, current(key), (unsigned long)readTiles(source).count);
        GUARD(source && source != dst && readTiles(source).count == 1);
        Sid tile2 = [readTiles(source).firstObject unsignedLongLongValue];
        NSWindow *anchor = window(s);
        anchor.ignoresMouseEvents = NO; anchor.opaque = YES; anchor.backgroundColor = NSColor.windowBackgroundColor;
        SEL join = NSSelectorFromString(@"_joinTiledFullScreenSpace:usingPosition:");
        Method meth = class_getInstanceMethod(NSWindow.class, join);
        GUARD(meth && !strcmp(method_getTypeEncoding(meth), "B32@0:8Q16Q24"));
        BOOL (*enter)(id, SEL, Sid, Sid) = (void *)method_getImplementation(meth);
        GUARD(enter(anchor, join, source, 2));
        GUARD(waitFor(2, ^BOOL { return readTiles(source).count == 2; }));
        printf("multi M9 companion joined the twin's Space\n");
        tick(.5);
        show(cid, (__bridge CFStringRef)key, dst);
        GUARD(waitFor(1.5, ^BOOL { return current(key) == dst; }));
        tick(.4);
        moveTile(cid, tile2, dst, 1);
        GUARD(waitFor(1, ^BOOL { return [readTiles(dst) containsObject:@(tile2)]; }));
        [anchor close];
        tick(.8);
        printf("multi M9 twin moved in: tiles %lu, index %lu, current is the group %d\n", (unsigned long)readTiles(dst).count,
               (unsigned long)[readTiles(dst) indexOfObject:@(tile2)], current(key) == dst);
        // Side by side: the twin at the right half (laid at index 1), then g0 at the left half. n is now 7.
        const CGFloat hw = floor((width - gapW) / 2);
        CGRect L = CGRectMake(x0, full.origin.y, hw, full.size.height), Rr = CGRectMake(x0 + hw + gapW, full.origin.y, width - hw - gapW, full.size.height);
        // (the other guests past the display first, with n = 7)
        void (^lay7)(Sid, unsigned, CGRect) = ^(Sid tile, unsigned w, CGRect r) {
          if (![readTiles(dst)[1] isEqual:@(tile)]) moveTile(cid, tile, dst, 1);
          CGFloat s7 = r.origin.x - (X + f0), R7 = D - s7 * 6 - f0 - r.size.width;
          CGFloat T7 = r.origin.y - Y, B7 = Y + H - CGRectGetMaxY(r);
          if ((s7 - sNow) * 6 >= R7 - rNow) { reserve(cid, dst, 15, 0, R7, T7, B7); gap(cid, dst, CGSizeMake(s7, 0)); }
          else { gap(cid, dst, CGSizeMake(s7, 0)); reserve(cid, dst, 15, 0, R7, T7, B7); }
          divide(cid, dst, 1, 0, CGPointMake(X + f0, Y), 1);
          sNow = s7; rNow = R7;
          BOOL ok = waitFor(.5, ^BOOL { CGRect a; return !bounds(cid, w, &a) && CGRectEqualToRect(a, r); });
          CGRect a = CGRectNull; bounds(cid, w, &a);
          printf("multi M9 laid %u at %s: %d (%s), tiles %lu\n", w, NSStringFromRect(r).UTF8String, ok, NSStringFromRect(a).UTF8String, (unsigned long)readTiles(dst).count);
        };
        CGRect off = CGRectMake(X + D + 40, full.origin.y, width, full.size.height);
        for (int k = 1; k < 4; k++) lay7(ts[slots[k]].unsignedLongLongValue, ids[slots[k]].unsignedIntValue, off);
        lay7(tile2, w2, Rr);
        lay7(tl[0], wl[0], L);
        tick(.4);
        CGRect a0 = CGRectNull, a2 = CGRectNull, hb = CGRectNull;
        bounds(cid, wl[0], &a0); bounds(cid, w2, &a2); bounds(cid, shell, &hb);
        printf("multi M9 one app's two windows: tiles %lu; base %s; first %s hits %d; twin %s hits %d\n", (unsigned long)readTiles(dst).count,
               NSStringFromRect(hb).UTF8String, NSStringFromRect(a0).UTF8String, hits(wl[0], L), NSStringFromRect(a2).UTF8String, hits(w2, Rr));
        selectGuest(p0);
        tick(1.5);
        bounds(cid, wl[0], &a0); bounds(cid, w2, &a2);
        printf("multi M9 after its app put in front and 1.5 s: first %s hits %d; twin %s hits %d; tiles %lu\n",
               NSStringFromRect(a0).UTF8String, hits(wl[0], L), NSStringFromRect(a2).UTF8String, hits(w2, Rr), (unsigned long)readTiles(dst).count);
        // Out again as a pair, never closed among three tiles or more (a closed window there stays a placeholder until
        // logout, decisions/2026-12-18-placeholder-tiles.md): a spare full-screen Space of the lab's own, made without
        // a switch, the twin moved into it as its second tile, then the spare's own window closed, leaving the twin
        // alone in that Space, as it came; it goes with the twin's window as its app exits.
        NSWindow *aux = window(s);
        [shells addObject:aux];
        SEL bg9 = NSSelectorFromString(@"_enterFullScreenModeForRestoration");
        Method m9 = class_getInstanceMethod(NSWindow.class, bg9);
        GUARD(m9 && !strcmp(method_getTypeEncoding(m9), "v16@0:8"));
        ((void (*)(id, SEL))method_getImplementation(m9))(aux, bg9);
        GUARD(waitFor(2, ^BOOL { Sid sp = isFull(key, aux.windowNumber, getpid()); return sp && readTiles(sp).count == 1; }));
        Sid spare9 = isFull(key, aux.windowNumber, getpid());
        printf("multi M9 spare %llu made, current is the group %d\n", spare9, current(key) == dst);
        moveTile(cid, tile2, spare9, 1);
        GUARD(waitFor(2, ^BOOL { return readTiles(spare9).count == 2 && readTiles(dst).count == 6; }));
        [aux close];
        GUARD(waitFor(2, ^BOOL { return [readTiles(spare9) isEqual:@[ @(tile2) ]]; }));
        tick(.5);
        setVals(cid, dst, (__bridge CFDictionaryRef) @{@"Max Tile Config" : @{@"Width" : @6, @"Height" : @1}});
        tileList("after the twin left");
        GUARD(trigger(cpath, @"-close1") && waitFor(3, ^BOOL { return ![[spaces()[key][@"Spaces"] valueForKey:@"id64"] containsObject:@(spare9)]; }));
        printf("multi M9 the twin's window closed alone in its Space: that Space gone\n");
        printf("multi M9 twin back alone in its own Space %llu: tiles there %lu, group tiles %lu, current is the group %d\n",
               spare9, (unsigned long)readTiles(spare9).count, (unsigned long)readTiles(dst).count, current(key) == dst);
        GUARD(SAFE && current(key) == dst && readTiles(dst).count == 6);
      }
      // M8: back: every guest on the whole page, the one selected before this block last.
      for (int k = 4; k >= 0; k--) {
        want[k] = full;
        BOOL ok = lay(k, full);
        if (!ok || readTiles(dst).count != 6 || ![readTiles(dst) containsObject:@(tl[k])]) {
          printf("multi M8 g%d laid %d\n", k, ok);
          tileList("in M8");
        }
      }
      sNow = -baseWidth;
      MarginGroupLayout back;
      GUARD(plan(260, 5, &back));
      gap(cid, dst, CGSizeMake(back.spacing, 0));
      apply(back, NO);
      position(back, NO);
      BOOL restored = waitFor(2, ^BOOL {
        for (int k = 0; k < 5; k++) { CGRect a; if (bounds(cid, wl[k], &a) || !CGRectEqualToRect(a, full)) return NO; }
        return YES;
      });
      report("M8 restored", 0);
      printf("multi restored %d\n", restored);
      GUARD(restored && SAFE && current(key) == dst && readTiles(dst).count == 6);
    }
    // --group-side with MARGIN_LAB_SPLIT: a split's two panes as two full-screen tiles side by side, with the group's
    // own layout only. macOS lays out the base and the tile after it (index 1); every other tile keeps the frame it had
    // when it was last there. So pane B is laid out at the right half from index 1, then pane A is moved to index 1 and
    // laid out at the left half, B kept where it was. Read back from the window server at each step, with five hit
    // points on each pane, again after 2 s, then each pane put back on the whole page (B first, then A).
    if (getenv("MARGIN_LAB_SPLIT")) {
      NSArray *order = readTiles(dst);
      GUARD(order.count == 6);
      int ia = -1, ib = -1;
      for (int i = 0; i < 5; i++) {
        if (ts[i].unsignedLongLongValue == [order[1] unsignedLongLongValue]) ia = i;
        if (ts[i].unsignedLongLongValue == [order[2] unsignedLongLongValue]) ib = i;
      }
      GUARD(ia >= 0 && ib >= 0);
      Sid ta = ts[ia].unsignedLongLongValue, tb = ts[ib].unsignedLongLongValue;
      unsigned wa = ids[ia].unsignedIntValue, wb = ids[ib].unsignedIntValue;
      pid_t pa = tasks[ia].processIdentifier, pb = tasks[ib].processIdentifier;
      const CGFloat x0 = area.origin.x + 260, width = 1400 - 260 - 8, gapW = 8, half = floor((width - gapW) / 2);
      CGRect full = CGRectMake(x0, area.origin.y + top, width, 900 - top - 8);
      CGRect left = CGRectMake(x0, full.origin.y, half, full.size.height);
      CGRect right = CGRectMake(x0 + half + gapW, full.origin.y, width - half - gapW, full.size.height);
      BOOL (^layoutFor)(CGRect, MarginGroupLayout *) = ^BOOL(CGRect r, MarginGroupLayout *out) {
        MarginRect display = {area.origin.x, area.origin.y, area.size.width, area.size.height};
        MarginRect page = {r.origin.x, r.origin.y, r.size.width, r.size.height};
        MarginPlacement placement = {page, display, display};
        return margin_layout_group(&placement, 5, baseWidth, out);
      };
      void (^lay)(Sid, CGRect) = ^(Sid tile, CGRect r) {
        MarginGroupLayout l;
        if (!layoutFor(r, &l)) { printf("split: no layout for %s\n", NSStringFromRect(r).UTF8String); return; }
        // (MARGIN_LAB_SHIFT: a pane right of the page's left laid out from the page's own layout, its left edge given by
        // a wider gap after the base, so the base keeps its width. Fails: the gap counts once per tile (n − 1), so the
        // two tiles' room goes below their minimums and macOS takes tiles out, the base among them: 6 tiles to 3.)
        if (getenv("MARGIN_LAB_SHIFT") && r.origin.x > x0) {
          CGRect from = CGRectMake(x0, r.origin.y, CGRectGetMaxX(r) - x0, r.size.height);
          MarginGroupLayout f;
          if (layoutFor(from, &f)) { f.spacing += r.origin.x - x0; l = f; }
        }
        if (![readTiles(dst)[1] isEqual:@(tile)]) moveTile(cid, tile, dst, 1);
        gap(cid, dst, CGSizeMake(l.spacing, 0));
        apply(l, NO);
        position(l, NO);
      };
      void (^show)(const char *, CGRect, CGRect) = ^(const char *label, CGRect ra, CGRect rb) {
        CGRect a = CGRectNull, b = CGRectNull, hb = CGRectNull;
        bounds(cid, wa, &a); bounds(cid, wb, &b); bounds(cid, shell, &hb);
        NSArray *now = readTiles(dst);
        NSMutableString *others = [NSMutableString string];
        for (int i = 0; i < 5; i++) if (i != ia && i != ib) {
          CGRect o = CGRectNull; bounds(cid, ids[i].unsignedIntValue, &o);
          [others appendFormat:@" g%d %@", i, NSStringFromRect(o)];
        }
        printf("split %s: tiles %lu, A at index %lu, B at index %lu; base %s A %s B %s | A hits %d, B hits %d,"
               " A matches %d, B matches %d |%s\n", label, (unsigned long)now.count,
               (unsigned long)[now indexOfObject:@(ta)], (unsigned long)[now indexOfObject:@(tb)],
               NSStringFromRect(hb).UTF8String, NSStringFromRect(a).UTF8String, NSStringFromRect(b).UTF8String,
               hits(wa, ra), hits(wb, rb), CGRectEqualToRect(a, ra), CGRectEqualToRect(b, rb), others.UTF8String);
      };
      show("start", left, right);
      lay(tb, right);
      tick(.6);
      show("1 B laid out at the right half from index 1", left, right);
      GUARD(SAFE && readTiles(dst).count == 6);
      lay(ta, left);
      tick(.6);
      show("2 A laid out at the left half from index 1", left, right);
      GUARD(SAFE && readTiles(dst).count == 6);
      selectGuest(pb);
      tick(.5);
      show("3 B's app in front", left, right);
      selectGuest(pa);
      tick(.5);
      show("4 A's app in front", left, right);
      tick(2);
      show("5 after 2 s", left, right);
      // The divider between them dragged 120 pt left: A's edge live (A at index 1), B's after (B to index 1 and back).
      CGRect left2 = left, right2 = right;
      left2.size.width -= 120; right2.origin.x -= 120; right2.size.width += 120;
      double t0 = now();
      lay(ta, left2);
      BOOL aMoved = waitFor(.5, ^BOOL { CGRect a; return !bounds(cid, wa, &a) && CGRectEqualToRect(a, left2); });
      printf("split 6 A's edge moved %d in %.1f ms\n", aMoved, (now() - t0) * 1000);
      show("6 A narrower, B as it was", left2, right);
      t0 = now();
      lay(tb, right2);
      lay(ta, left2);
      BOOL bMoved = waitFor(.5, ^BOOL { CGRect a, b; return !bounds(cid, wa, &a) && !bounds(cid, wb, &b) &&
                                         CGRectEqualToRect(a, left2) && CGRectEqualToRect(b, right2); });
      printf("split 7 B followed %d in %.1f ms\n", bMoved, (now() - t0) * 1000);
      selectGuest(pa);
      tick(.4);
      show("7 B wider, A in front", left2, right2);
      // Stacked: B at the bottom half, A at the top half.
      const CGFloat hh = floor((full.size.height - gapW) / 2);
      CGRect topR = CGRectMake(x0, full.origin.y, width, hh);
      CGRect bottomR = CGRectMake(x0, full.origin.y + hh + gapW, width, full.size.height - hh - gapW);
      lay(tb, bottomR);
      tick(.5);
      lay(ta, topR);
      tick(.5);
      selectGuest(pb);
      tick(.4);
      selectGuest(pa);
      tick(.6);
      show("8 stacked, A on top, B below", topR, bottomR);
      // Back: B on the whole page, then A, the selected one last (as the run before this block left it).
      lay(tb, full);
      tick(.5);
      lay(ta, full);
      BOOL restored = waitFor(2, ^BOOL {
        CGRect a, b;
        return !bounds(cid, wa, &a) && !bounds(cid, wb, &b) && CGRectEqualToRect(a, full) && CGRectEqualToRect(b, full);
      });
      show("9 restored", full, full);
      printf("split restored %d\n", restored);
      GUARD(restored && SAFE && current(key) == dst && readTiles(dst).count == 6);
    }
    for (int i = 0; i < 5; i++) {
      GUARD(matches(ids[i].intValue, ts[i].unsignedLongLongValue, dst, tasks[i].processIdentifier));
      // The host resolves the AX document and checks for sheets during
      // admission. Repeat the live prompt check on every selection too.
      if (getenv("MARGIN_LAB_DRAG"))
        GUARD(resolveGuest(ids[i].unsignedIntValue, tasks[i].processIdentifier) &&
              prompt(tasks[i], ids[i].unsignedIntValue) == Clear);
      frame("before", ids[i].intValue);
    }
    int keyCount[5] = {0};
    int retire[] = {1, 4, 0, 3}, survive[] = {4, 0, 3, 2};
    double originX = area.origin.x;
    GUARD([spaces()[key][@"Spaces"] count] == 2 && readTiles(dst).count == 6);
    NSMutableArray<NSNumber *> *times = [NSMutableArray array];
    CGRect toolbarFrame = CGRectMake(originX, area.origin.y, 1400, top);
    __block CGRect sidebarFrame = CGRectMake(originX, area.origin.y + top, 260, 900 - top);
    NSPanel *sidebar = controls(sidebarFrame);
    NSPanel *toolbar = controls(toolbarFrame);
    [shells addObjectsFromArray:@[ sidebar, toolbar ]];
    GUARD(SAFE && sidebar.screen == screen(ident) && toolbar.screen == screen(ident) && current(key) == dst);
    [sidebar orderFrontRegardless];
    [toolbar orderFrontRegardless];
    [sidebar setFrame:appKitFrame(sidebarFrame) display:YES];
    [toolbar setFrame:appKitFrame(toolbarFrame) display:YES];
    // The real page is rendered above the two input probes. Ignore mouse
    // events on this layer. The lab does not drive Margin's click router.
    if (ui) {
      GUARD(SAFE && [ui start:area] && ui.panel.screen == screen(ident) && current(key) == dst &&
            [on((unsigned)ui.panel.windowNumber) isEqual:@[ @(dst) ]]);
    }
    BOOL (^controlsReady)(void) = ^BOOL {
      return (!ui || (ui.panel.visible && ui.panel.onActiveSpace && ui.panel.ignoresMouseEvents &&
                      CGRectEqualToRect(ui.panel.frame, appKitFrame(area)))) &&
             controlHit(sidebar, sidebarFrame, dst) && controlHit(toolbar, toolbarFrame, dst);
    };
    if (!waitFor(.5, controlsReady)) {
      reportControl(sidebar, sidebarFrame);
      reportControl(toolbar, toolbarFrame);
      GUARD(NO);
    }
    // Capture the bounded set of verified guests. The coordinator lives in
    // Margin's shared core. A new request cannot confirm an earlier admission.
    MarginGuest *admitted = guests;
    uint64_t *generations = claims;
    int *keys = keyCount;
    BOOL drag = ui && getenv("MARGIN_LAB_DRAG");

    // Use a single display snapshot for isolation and selection. A second
    // query could validate the two conditions against different Spaces.
    BOOL (^onGroup)(void) = ^BOOL {
      if (!idle())
        return NO;
      NSDictionary *rows = spaces();
      return isolated(before, rows, key, ident) && [rows[key][@"Current Space"][@"id64"] isEqual:@(dst)];
    };
    __block int selected = -1;
    __block MarginTicket selection = {0};
    BOOL (^select)(int, CGRect, const char *) = ^BOOL(int i, CGRect page, const char *phase) {
      double started = now();
      unsigned w = ids[i].unsignedIntValue;
      pid_t pid = tasks[i].processIdentifier;
      CGRect actual;
      if (!onGroup() || !matches(w, ts[i].unsignedLongLongValue, dst, pid) ||
          bounds(cid, w, &actual) || !controlsReady())
        return NO;
      if (selected >= 0 && selected != i && tasks[selected].running &&
          prompt(tasks[selected], ids[selected].unsignedIntValue) != Clear)
        return NO;
      // Both AX reads may yield. Never publish a new tab or activate a
      // launch whose window, Space or prompt changed while checking it.
      if (!resolveGuest(w, pid) || prompt(tasks[i], w) != Clear || !onGroup() ||
          !matches(w, ts[i].unsignedLongLongValue, dst, pid) || identity(tasks[i], w).launch != admitted[i].launch)
        return NO;
      if (!CGRectEqualToRect(page, actual)) {
        if (!drag || selected < 0 || selected == i)
          return NO;
        unsigned old = ids[selected].unsignedIntValue;
        pid_t prior = tasks[selected].processIdentifier;
        Sid tile = ts[i].unsignedLongLongValue;
        BOOL (^validFit)(void) = ^BOOL {
          NSArray *order = readTiles(dst);
          return onGroup() && order.count == 6 && [order.firstObject isEqual:@(base)] &&
                 matchesIn(order, shell, base, dst, ownerPID) && matchesIn(order, w, tile, dst, pid) &&
                 matchesIn(order, old, ts[selected].unsignedLongLongValue, dst, prior) &&
                 margin_presentations_can_detach(core, pane, admitted[i], generations[i], selection);
        };
        MarginGroupLayout layout;
        if (!plan((int)sidebarFrame.size.width, 5, &layout) || !validFit())
          return NO;
        if (![readTiles(dst)[1] isEqual:@(tile)])
          moveTile(cid, tile, dst, 1);
        if (!validFit() || ![readTiles(dst)[1] isEqual:@(tile)])
          return NO;
        position(layout, NO);
        if (!waitFor(.30, ^BOOL {
              CGRect r;
              return !bounds(cid, w, &r) && CGRectEqualToRect(page, r);
            }) || prompt(tasks[selected], old) != Clear || prompt(tasks[i], w) != Clear ||
            !validFit() || !controlsReady() || !focused(prior, old) || !hits(old, page) ||
            bounds(cid, old, &actual) || !CGRectEqualToRect(actual, page))
          return NO;
        printf("fitted incoming %d in %.2f ms\n", i, (now() - started) * 1000);
      }
      MarginTicket ticket = margin_presentations_reserve(core, pane, admitted[i]);
      if (!ticket.request)
        return NO;
      int previousIndex = selected, width = (int)sidebarFrame.size.width;
      MarginTicket previous = selection;
      [ui select:i width:width started:started];
      NSInteger sent = ui.sent;
      void (^reject)(void) = ^{
        // A failed read is not proof that the outgoing app kept focus.
        // The original ticket is still retired when the evidence is absent.
        MarginGuest observed = {0};
        uint64_t generation = 0;
        if (ui && previousIndex >= 0 && tasks[previousIndex].running && ui.sent == sent) {
          unsigned old = ids[previousIndex].unsignedIntValue;
          pid_t owner = tasks[previousIndex].processIdentifier;
          CGRect frame;
          if (prompt(tasks[previousIndex], old) == Clear && focused(owner, old) && onGroup() &&
              matches(old, ts[previousIndex].unsignedLongLongValue, dst, owner) &&
              !bounds(cid, old, &frame) && CGRectEqualToRect(frame, page) && controlsReady() &&
              hits(old, page) && front() == owner) {
            observed = identity(tasks[previousIndex], old);
            generation = generations[previousIndex];
          }
        }
        rejectSelection(ui, sent, core, pane, ticket, previous, previousIndex, width, observed, generation);
      };
      double beforeAX = now();
      BOOL accepted = selectGuest(pid);
      double raised = now();
      if (!accepted || !waitFor(.45, ^BOOL {
            return front() == pid && hits(w, page);
          })) {
        reject();
        return NO;
      }
      double hit = now();
      if (prompt(tasks[i], w) != Clear || !onGroup() || !focused(pid, w) ||
          !matches(w, ts[i].unsignedLongLongValue, dst, pid) ||
          !margin_presentations_confirm(core, pane, ticket, identity(tasks[i], w))) {
        reject();
        return NO;
      }
      double confirmed = now();
      if (!sendKey(tasks[i], w, ++keys[i]))
        return NO;
      double keyTime = (now() - started) * 1000;
      printf("%s %d focus + hit %.2f ms, key %.2f ms (checks %.2f, activation %.2f)\n", phase, i,
             (hit - started) * 1000, keyTime, (beforeAX - started) * 1000, (raised - beforeAX) * 1000);
      if (keyTime > 99)
        printf("slow switch: focus wait %.2f ms, confirmation %.2f, directed key %.2f\n",
               (hit - raised) * 1000, (confirmed - hit) * 1000, keyTime - (confirmed - started) * 1000);
      double end = now() + .300;
      do {
        @autoreleasepool {
          if (front() != pid || bounds(cid, w, &actual) || !CGRectEqualToRect(page, actual) ||
              current(key) != dst || !hits(w, page) || !controlsReady())
            return NO;
          if (now() >= end)
            break;
          tick(.012);
        }
      } while (YES);
      if (!SAFE || !focused(pid, w) || !matches(w, ts[i].unsignedLongLongValue, dst, pid))
        return NO;
      if (ui && ![ui matches:i])
        return NO;
      if (ui.times.lastObject.doubleValue > 99)
        printf("slow interface: %s %d drawn %.2f ms\n", phase, i, ui.times.lastObject.doubleValue);
      [times addObject:@(keyTime)];
      selected = i;
      selection = ticket;
      return YES;
    };
    CGRect initial = CGRectMake(originX + 260, area.origin.y + top, 1132, 892 - top);
    for (int round = 0; round < 20; round++) {
      GUARD(select(round % 5, initial, "initial"));
    }
    if (getenv("MARGIN_LAB_OVERVIEW")) {
      GUARD(SAFE && front() == tasks[4].processIdentifier && current(key) == dst);
      GUARD(checkOverview(area, before.count + 1, tasks[4], ids[4].unsignedIntValue));
      GUARD(onGroup() && front() == tasks[4].processIdentifier && controlsReady() &&
            focused(tasks[4].processIdentifier, ids[4].unsignedIntValue) &&
            hits(ids[4].unsignedIntValue, initial));
    }
    if (interactive) {
      unsigned w = ids[4].unsignedIntValue;
      NSTask *child = tasks[4];
      GUARD(SAFE && selected == 4 && front() == child.processIdentifier && prompt(child, w) == Clear);
      GUARD(trigger(ch[4], @"-ask") && waitFor(2, ^BOOL {
              return prompt(child, w) == Asking;
            }));
      GUARD(!select(0, initial, "unexpected") && onGroup() && selected == 4 &&
            front() == child.processIdentifier && prompt(child, w) == Asking &&
            matches(w, ts[4].unsignedLongLongValue, dst, child.processIdentifier));
      GUARD(trigger(ch[4], @"-cancel"));
      BOOL answered = waitFor(2, ^BOOL {
        return [NSFileManager.defaultManager fileExistsAtPath:[ch[4] stringByAppendingString:@"-answered"]] &&
               prompt(child, w) == Clear && hits(w, initial);
      });
      printf("cancel: completed %d, prompt %d, focused %d, hits %d, still running %d\n",
             [NSFileManager.defaultManager fileExistsAtPath:[ch[4] stringByAppendingString:@"-answered"]],
             prompt(child, w), focused(child.processIdentifier, w), hits(w, initial), child.running);
      GUARD(answered && onGroup() && front() == child.processIdentifier);
      // A cancelled sheet can leave the app frontmost with no focused
      // document. Restore only the same verified document after cancellation.
      if (!focused(child.processIdentifier, w)) {
        AXUIElementRef document = (__bridge AXUIElementRef)windows[@(w)];
        GUARD(document && matches(w, ts[4].unsignedLongLongValue, dst, child.processIdentifier) &&
              prompt(child, w) == Clear && front() == child.processIdentifier);
        AXError raised = AXUIElementPerformAction(document, kAXRaiseAction);
        printf("restoring cancelled document: raise %d\n", raised);
        GUARD(!raised && waitFor(.45, ^BOOL {
          return focused(child.processIdentifier, w);
        }));
      }
      GUARD(select(4, initial, "cancelled") && select(0, initial, "resumed") &&
            select(4, initial, "resumed"));
      puts("Close cancelled, the original window still accepts input, switching resumed.");
    }
    // The normal resize case ends at 364. The live drag returns to 260.
    const int finalWidth = drag ? 260 : 364;
    MarginGroupLayout finalLayout;
    GUARD(plan(finalWidth, 5, &finalLayout));
    CGRect (^pageAt)(int) = ^CGRect(int width) {
      return CGRectMake(originX + width, area.origin.y + top, 1392 - width, 892 - top);
    };
    if (drag) {
      void (*fenced)(unsigned, Sid, Sid, Sid, CGPoint, Sid, mach_port_t) =
          dlsym(lib, "SLSSpaceClientDrivenMoveSpacersToPointFenced");
      SEL layer = NSSelectorFromString(@"_windowLayerContext");
      SEL fence = NSSelectorFromString(@"createFencePort");
      Method getLayer = class_getInstanceMethod([host class], layer);
      GUARD(fenced && getLayer && !strcmp(method_getTypeEncoding(getLayer), "@16@0:8"));
      id context = ((id (*)(id, SEL))objc_msgSend)(host, layer);
      Method createFence = class_getInstanceMethod([context class], fence);
      GUARD(createFence && !strcmp(method_getTypeEncoding(createFence), "I16@0:8"));
      int deltas[] = {120, -120, 60, -60}, frames[] = {120, 120, 30, 30}, picks[] = {4, 0, 1, 1};
      for (int pass = 0; pass < 4; pass++) {
        const int active = picks[pass];
        int width = (int)sidebarFrame.size.width;
        const int goal = width + deltas[pass];
        const unsigned visible = ids[active].unsignedIntValue;
        const Sid tile = ts[active].unsignedLongLongValue;
        const pid_t process = tasks[active].processIdentifier;
        if (selected != active)
          GUARD(select(active, pageAt(width), "after-drag"));
        // Inspect both windows against one order per sample. Four separate
        // reads can straddle a change of membership during the same frame.
        __block BOOL adjacent = NO, requireAdjacent = NO;
        BOOL (^valid)(void) = ^BOOL {
          if (!idle() || front() != process)
            return NO;
          NSDictionary *rows = spaces();
          if (!isolated(before, rows, key, ident) || !groupRestored(rows[key], desk, dst))
            return NO;
          NSArray *order = readTiles(dst);
          adjacent = order.count == 6 && [order[1] isEqual:@(tile)];
          return order.count == 6 && (!requireAdjacent || adjacent) && [order.firstObject isEqual:@(base)] &&
                 matchesIn(order, visible, tile, dst, process) && matchesIn(order, shell, base, dst, ownerPID);
        };
        GUARD(valid() && focused(process, visible) && prompt(tasks[active], visible) == Clear);
        if (!adjacent)
          moveTile(cid, tile, dst, 1);
        requireAdjacent = YES;
        GUARD(valid());
        // If the page grows, leave the old sidebar hit area in place until
        // the foreground document actually covers the newly exposed strip.
        // On shrink, cover the strip before changing the reservation.
        // A theme's resize handle already owns part of the page. While
        // dragging, aim for its midpoint. Only the handle can absorb a
        // delayed panel frame. Check *every* pixel there for a third owner.
        // With no overlap the two adjacent pixels must match exactly.
        const int grip = ui.grip;
        printf("drag handle extends %d points into the page\n", grip);
        GUARD(grip >= 0 && grip < 20);
        NSInteger bar = sidebar.windowNumber;
        // -1 is a misrouted hit. 0 means the old panel still covers
        // the edge. 1 means the new edge has taken effect.
        int (^edgeState)(int, int) = ^int(int x, int overlap) {
          int settled = 1;
          CGFloat y = floor(NSMidY(appKitFrame(sidebarFrame)));
          for (int j = -1; j <= overlap; j++) {
            NSInteger hit = [NSWindow windowNumberAtPoint:NSMakePoint(originX + x + j, y)
                                belowWindowWithWindowNumber:0];
            if (hit != bar && hit != visible) {
              printf("unexpected owner %ld at %d (controls %ld, page %u)\n", hit, x + j, bar, visible);
              return -1;
            }
            if ((j == -1 && hit != bar) || (j == overlap && hit != visible))
              settled = 0;
          }
          return settled;
        };
        __block BOOL yielded = NO;
        BOOL (^coverTo)(int, int) = ^BOOL(int x, int overlap) {
          yielded = NO;
          int edge = x + overlap / 2;
          if (sidebarFrame.size.width != edge) {
            sidebarFrame.size.width = edge;
            // This panel is an input probe. The WebKit layer above it
            // draws the sidebar. Commit the hit area without forcing a
            // second synchronous paint of the otherwise empty panel.
            [sidebar setFrame:appKitFrame(sidebarFrame) display:NO];
            [CATransaction flush];
          }
          // Never shrink the page until its vacated area is covered.
          // On expansion the previous hit panel can lag only inside
          // the grip. A third owner at any time fails the test.
          const double until = now() + .1;
          do {
            int state = edgeState(x, overlap);
            if (state != 0)
              return state == 1;
            yielded = YES;
            tick(.001);
          } while (now() < until && valid());
          return NO;
        };
        GUARD(edgeState(width, 0) == 1 && coverTo(width, grip));
        int guardedEdge = width;
        [ui dragBy:deltas[pass] frames:frames[pass]];
        NSMutableArray<NSNumber *> *latencies = [NSMutableArray array];
        int writes = 0, misses = 0;
        BOOL pending = NO;
        double requested = 0, issued = 0, end = now() + 6;
        double worst = 0, preflight = 0, arrival = 0, cover = 0;
        while (now() < end) {
          @autoreleasepool {
            // Wake as soon as WebKit posts a frame instead of sleeping
            // through the remainder of a polling interval. Keep the same
            // upper bound and recheck every owner before changing geometry.
            CFRunLoopRunInMode(kCFRunLoopDefaultMode, .0015, true);
            GUARD(!ui.failed && valid());
            CGRect actual;
            GUARD(!bounds(cid, visible, &actual));
            BOOL edgeChecked = NO;
            if (pending && CGRectEqualToRect(actual, pageAt(width))) {
              double observed = now();
              if (guardedEdge != width) {
                GUARD(coverTo(width, grip));
                guardedEdge = width;
                // coverTo just checked all the grip pixels at this width.
                // No window change or event processing before the next check.
                edgeChecked = YES;
              }
              double done = now();
              [latencies addObject:@((done - requested) * 1000)];
              if (done - requested > worst) {
                worst = done - requested;
                preflight = issued - requested;
                arrival = observed - issued;
                cover = done - observed;
              }
              pending = NO;
            }
            GUARD(edgeChecked || edgeState(guardedEdge, grip) == 1);
            if (pending)
              continue;
            if (!hits(visible, actual) || !controlsReady())
              misses++;
            int left = [ui.insets[@"left"] intValue];
            if (left == width) {
              if (ui.dragDone && width == goal)
                break;
              continue;
            }
            GUARD(left >= MIN(width, goal) && left <= MAX(width, goal) &&
                  [ui.insets[@"top"] intValue] == top && [ui.insets[@"right"] intValue] == 8 &&
                  [ui.insets[@"bottom"] intValue] == 8);
            width = left;
            requested = ui.edgeAt;
            if (width > guardedEdge) {
              // This iteration already verified the group. Recheck if
              // waiting for the panel let the run loop process events.
              GUARD(coverTo(width, grip) && (!yielded || valid()));
              guardedEdge = width;
            }
            MarginTicket updated = margin_presentations_resize_shown(core, pane, selection, admitted[active],
                                                                     claims[active]);
            GUARD(updated.request && updated.request == selection.request &&
                  updated.layout == selection.layout + 1);
            selection = updated;
            pending = YES;
            writes++;
            MarginGroupLayout visibleLayout;
            GUARD(plan(width, 5, &visibleLayout));
            issued = now();
            // Keep the shell tile anchored. The left inset is the divider alone.
            mach_port_t port = ((mach_port_t (*)(id, SEL))objc_msgSend)(context, fence);
            GUARD(MACH_PORT_VALID(port));
            fenced(cid, dst, 1, 0, CGPointMake(visibleLayout.base_first_x, area.origin.y), 1, port);
            mach_port_deallocate(mach_task_self(), port);
            [CATransaction flush];
          }
        }
        double released = now();
        GUARD(valid() && coverTo(width, 0) && edgeState(width, 0) == 1);
        NSArray *ranked = [latencies sortedArrayUsingSelector:@selector(compare:)];
        double p95 = ranked.count ? [ranked[(95 * ranked.count - 1) / 100] doubleValue] : INFINITY;
        printf("drag %d: %d frames, %d writes, %lu followed, p95 %.2f ms, misses %d, edge %d wanted %d, done "
               "%d\n",
               pass, frames[pass], writes, ranked.count, p95, misses, width, goal, ui.dragDone);
        printf("slowest fit %.2f ms: before write %.2f, until observed %.2f, finish cover %.2f\n",
               worst * 1000, preflight * 1000, arrival * 1000, cover * 1000);
        GUARD(width == goal && !pending && ui.dragDone && valid() && !misses && hits(visible, pageAt(width)));
        if (p95 > 25 || writes < frames[pass] / 3 || ranked.count * 10 < (unsigned)writes * 9)
          step = 24;
        ui.width = width;
        GUARD([ui matches:active]);
        GUARD(valid() && focused(process, visible));
        printf("release %d verified in %.2f ms\n", pass, (now() - released) * 1000);
      }
      GUARD(select(2, pageAt(finalWidth), "after-drag"));
      // Revisit the first app resized at the wider sidebar. The return
      // to 2 must stay warm. Check all five together before any removal.
      GUARD(select(4, pageAt(finalWidth), "revisit") && select(2, pageAt(finalWidth), "revisit"));
      for (int i = 0; i < 5; ++i) {
        CGRect r;
        unsigned w = ids[i].unsignedIntValue;
        GUARD(matches(w, ts[i].unsignedLongLongValue, dst, tasks[i].processIdentifier) &&
              !bounds(cid, w, &r) && CGRectEqualToRect(r, pageAt(finalWidth)));
      }
    } else {
      for (int j = 0; j < 5; j++) {
        int i = 4 - j;
        unsigned w = ids[i].intValue;
        GUARD(SAFE && current(key) == dst &&
              matches(w, ts[i].unsignedLongLongValue, dst, tasks[i].processIdentifier) &&
              [readTiles(dst).firstObject isEqual:@(base)]);
        if (j)
          moveTile(cid, ts[i].unsignedLongLongValue, dst, 1);
        if (!j)
          apply(finalLayout, NO);
        position(finalLayout, NO);
        GUARD(waitFor(.4, ^BOOL {
          CGRect r;
          return !bounds(cid, w, &r) &&
                 CGRectEqualToRect(CGRectMake(originX + 364, area.origin.y + top, 1028, 892 - top), r);
        }));
        frame("resized", w);
      }
      sidebarFrame.size.width = 364;
      [sidebar setFrame:appKitFrame(sidebarFrame) display:YES];
    }
    tick(.2);
    GUARD(controlsReady());
    if (crash) {
      NSString *token = CFBridgingRelease(readName(cid, base));
      // Persist identities before the owner exits. Never search by name alone.
      GUARD(token.length == 36 && byName(cid, (__bridge CFStringRef)token) == base && SAFE &&
            current(key) == dst && owner.running && matches(shell, base, dst, ownerPID));
      crashedShell = shell;
      crashedBase = base;
      NSArray *expectedTiles = readTiles(dst);
      NSString *checkpoint = [record stringByAppendingString:@"-saved"];
      NSMutableArray *documents = [NSMutableArray array];
      for (int i = 0; i < 5; i++) {
        [documents addObject:@{
          @"pid" : @(guests[i].pid),
          @"window" : @(guests[i].window),
          @"launch" : @(guests[i].launch),
          @"tile" : ts[i],
          @"uuid" : labels[ts[i]]
        }];
      }
      NSDictionary *saved = @{
        @"documents" : documents,
        @"tiles" : expectedTiles,
        @"display" : key,
        @"space" : @(dst),
        @"parent" : labels[@(dst)],
        @"base" : labels[@(base)],
        @"name" : token,
        @"shell" : @(shell)
      };
      GUARD([saved writeToFile:checkpoint atomically:YES] && trigger(record, @"-exit") &&
            waitFor(2,
                    ^BOOL {
                      return !owner.running;
                    }) &&
            owner.terminationStatus == 47);
      tick(.6);
      printf("owner exit: same Space %d, group %llu, base %llu, old window %u, parent %s, base %s, remaining "
             "%lu\n",
             current(key) == dst, dst, base, shell, [labels[@(dst)] UTF8String], [labels[@(base)] UTF8String],
             readTiles(dst).count);
      // Drop all presentation state and cached accessibility objects. Require
      // a new admission for every live document before moving the stale tile.
      margin_presentations_close(core, pane.lifetime);
      margin_presentations_close(core, otherPane.lifetime);
      margin_presentations_free(core);
      windows = nil;
      selection = (MarginTicket){0};
      core = margin_presentations_new();
      pane = (MarginDestination){margin_presentations_open(core), 0};
      otherPane = (MarginDestination){margin_presentations_open(core), 0};
      memset(guests, 0, sizeof(guests));
      memset(claims, 0, sizeof(claims));
      NSDictionary *journal = [NSDictionary dictionaryWithContentsOfFile:checkpoint];
      GUARD([journal isEqual:saved] && SAFE && current(key) == dst &&
            [journal[@"parent"] isEqual:[val(dst)[@"uuid"] description]] &&
            [readTiles(dst) isEqual:expectedTiles] && placeholder(shell, base, journal[@"base"], dst));
      for (int i = 0; i < 5; i++) {
        MarginGuest currentGuest = identity(tasks[i], ids[i].unsignedIntValue);
        NSDictionary *doc = journal[@"documents"][i];
        GUARD(currentGuest.launch && [doc[@"launch"] isEqual:@(currentGuest.launch)] &&
              [doc[@"pid"] isEqual:@(currentGuest.pid)] && [doc[@"window"] isEqual:@(currentGuest.window)] &&
              [doc[@"tile"] isEqual:ts[i]] &&
              [doc[@"uuid"] isEqual:[val(ts[i].unsignedLongLongValue)[@"uuid"] description]] &&
              matches(currentGuest.window, ts[i].unsignedLongLongValue, dst, currentGuest.pid));
        // Rebuild the AX lookup as well. The previous selection may still
        // have a sheet, so read its prompt before allowing a new selection.
        GUARD(resolveGuest(currentGuest.window, currentGuest.pid) &&
              prompt(tasks[i], currentGuest.window) == Clear);
        guests[i] = currentGuest;
        claims[i] = margin_presentations_claim(core, pane, currentGuest);
        GUARD(claims[i] && !margin_presentations_reserve(core, otherPane, currentGuest).request);
      }
      GUARD(!host.isVisible && host.screen == screen(ident) && SAFE && current(key) == dst);
      restore(host, bg);
      tick(.6);
      Sid temp = isFull(key, host.windowNumber, getpid());
      GUARD(SAFE && current(key) == dst && temp && temp != dst && readTiles(temp).count == 1);
      Sid fresh = [readTiles(temp).firstObject unsignedLongLongValue];
      labels[@(temp)] = [val(temp)[@"uuid"] description];
      labels[@(fresh)] = [val(fresh)[@"uuid"] description];
      printf("spare %llu uuid %s, new tile %llu, uuid %s, shell %ld\n", temp, [labels[@(temp)] UTF8String],
             fresh, [labels[@(fresh)] UTF8String], host.windowNumber);
      CFTypeRef (*create)(unsigned) = dlsym(lib, "SLSTransactionCreate");
      void (*transfer)(CFTypeRef, Sid, Sid, Sid) = dlsym(lib, "SLSTransactionSpaceTileMoveToSpaceAtIndex");
      void (*commit)(CFTypeRef, int) = dlsym(lib, "SLSTransactionCommit");
      GUARD(create && transfer && commit && SAFE && current(key) == dst &&
            matches(host.windowNumber, fresh, temp, getpid()) && [readTiles(dst) isEqual:expectedTiles] &&
            byName(cid, (__bridge CFStringRef)token) == base &&
            placeholder(shell, base, journal[@"base"], dst));
      CFTypeRef batch = create(cid);
      GUARD(batch);
      transfer(batch, base, temp, 1);
      transfer(batch, fresh, dst, 0);
      commit(batch, 0);
      CFRelease(batch);
      tick(.38);
      NSMutableArray *updated = [expectedTiles mutableCopy];
      updated[0] = @(fresh);
      printf("after exchange current %d same layout %d spare count %lu new shell %d retired %d\n",
             current(key) == dst, [readTiles(dst) isEqual:updated], readTiles(temp).count,
             matches(host.windowNumber, fresh, dst, getpid()),
             placeholder(shell, base, journal[@"base"], temp));
      for (int i = 0; i < 5; i++)
        frame("post recovery", ids[i].unsignedIntValue);
      GUARD(SAFE && current(key) == dst && [readTiles(dst) isEqual:updated] &&
            matches(host.windowNumber, fresh, dst, getpid()));
      if ([readTiles(temp) isEqual:@[ @(base) ]] && placeholder(shell, base, journal[@"base"], temp) &&
          [labels[@(temp)] isEqual:[val(temp)[@"uuid"] description]] &&
          byName(cid, (__bridge CFStringRef)token) == base) {
        NSWindow *cleanup = window(screen(ident));
        GUARD(SAFE && cleanup.screen == screen(ident) && !cleanup.visible && current(key) == dst);
        BOOL submitted = replace(cleanup, replaceS, token);
        tick(.90);
        printf("cleanup restored=%d own=%d\n", submitted,
               matches(cleanup.windowNumber, base, temp, getpid()));
        [cleanup close];
        tick(1.25);
      }
      GUARD(SAFE && current(key) == dst && [spaces()[key][@"Spaces"] count] == 2 &&
            [readTiles(dst) isEqual:updated]);
      base = fresh;
      shell = host.windowNumber;
      ownerPID = getpid();
      // A divider change can update a parked guest without changing its Space.
      // Replay only the affected placements, preserving the foreground guest.
      for (int i = 0; i < 5; i++) {
        CGRect f, needed = CGRectMake(originX + 364, area.origin.y + top, 1028, 892 - top);
        unsigned w = ids[i].unsignedIntValue;
        Sid t = ts[i].unsignedLongLongValue;
        GUARD(SAFE && current(key) == dst && matches(shell, base, dst, ownerPID) &&
              [readTiles(dst).firstObject isEqual:@(base)] &&
              matches(w, t, dst, tasks[i].processIdentifier) && !bounds(cid, w, &f));
        if (!CGRectEqualToRect(f, needed)) {
          moveTile(cid, t, dst, 1);
          position(finalLayout, NO);
          GUARD(waitFor(.6, ^BOOL {
            CGRect frame;
            return !bounds(cid, w, &frame) && CGRectEqualToRect(frame, needed);
          }));
        }
      }
      printf("recovered exact group, verifying each guest\n");
      for (int i = 0; i < 5; i++) {
        GUARD(select(i, CGRectMake(originX + 364, area.origin.y + top, 1028, 892 - top), "recovered"));
      }
    }
    NSMutableIndexSet *released = [NSMutableIndexSet indexSet];
    BOOL (^onDesktop)(int) = ^BOOL(int i) {
      unsigned number = ids[i].unsignedIntValue;
      MarginGuest currentGuest = identity(tasks[i], number);
      CGRect frame;
      return currentGuest.launch && currentGuest.launch == admitted[i].launch &&
             currentGuest.pid == admitted[i].pid && currentGuest.window == admitted[i].window &&
             [on(number) isEqual:@[ @(desk) ]] && !bounds(cid, number, &frame) &&
             CGRectEqualToRect(frame, NSRectFromString(origins[i][@"frame"]));
    };
    for (int pass = 0; pass < 4; pass++) {
      int leave = retire[pass], lead = survive[pass], other = 2;
      printf("pass %d leave %d, keep %d\n", pass, leave, lead);
      Sid middle = ts[leave].unsignedLongLongValue;
      unsigned old = ids[leave].unsignedIntValue, chosen = ids[lead].unsignedIntValue;
      pid_t expected = tasks[lead].processIdentifier;
      NSString *uuid = labels[@(middle)];
      GUARD(uuid && [uuid isEqual:[val(middle)[@"uuid"] description]]);
      CGRect wanted = pageAt(finalWidth);
      int active = interactive ? leave : lead;
      GUARD(select(active, wanted, "before-close"));
      if (!ui)
        tick(.23);
      double removal = now();
      printf("active fixture %d selected %d\n", front(), tasks[active].processIdentifier);
      GUARD(SAFE && front() == tasks[active].processIdentifier && current(key) == dst &&
            tasks[leave].running && matches(old, middle, dst, tasks[leave].processIdentifier));

      if (!returning) {
        double quitting = now();
        GUARD(trigger(ch[leave], @"-quit") && waitFor(2, ^BOOL {
                return !tasks[leave].running;
              }));
        if (interactive) {
          pid_t next = front();
          BOOL ours = next == getpid() || next == tasks[leave].processIdentifier;
          for (NSTask *p in tasks)
            if (p.running && next == p.processIdentifier)
              ours = YES;
          printf("foreground after exit is a fixture %d, still on group %d\n", ours, current(key) == dst);
          GUARD(ours && SAFE && current(key) == dst && !owns(old, tasks[leave].processIdentifier) &&
                prompt(tasks[lead], chosen) == Clear && front() == next && select(lead, wanted, "survivor"));
          printf("foreground exit through stable selection %.2f ms\n", (now() - quitting) * 1000);
        }
        GUARD(settled(.40, ^BOOL {
          return current(key) == dst && front() == expected && placeholder(old, middle, uuid, dst);
        }));
        printf("destination %llu middle %llu original id %u uuid %s record %s\n", dst, middle, old,
               uuid.UTF8String,
               [[val(middle) dictionaryWithValuesForKeys:@[ @"fs_wid", @"TileWindowID", @"appName" ]]
                   description]
                   .UTF8String);
        printf("quit, original tile present %d, placeholder %d, focus retained %d\n",
               [readTiles(dst) containsObject:@(middle)], placeholder(old, middle, uuid, dst),
               front() == expected);
        GUARD(SAFE && current(key) == dst && placeholder(old, middle, uuid, dst) &&
              matches(chosen, ts[lead].unsignedLongLongValue, dst, expected) && front() == expected);
      }
      // Keep the original ticket across asynchronous work. A subsequent
      // selection or a recycled admission must invalidate the whole plan.
      MarginTicket protectedSelection = selection;
      uint64_t generation = claims[leave];
      BOOL (^detachable)(void) = ^BOOL {
        return selected == lead &&
               margin_presentations_can_detach(core, pane, admitted[leave], generation, protectedSelection);
      };
      GUARD(detachable());
      NSWindow *aux = nil;
      NSString *channel = [ch[leave] stringByAppendingString:@"-exchange"];
      unsigned anchor;
      pid_t holder;
      if (returning) {
        // A same-process window can steal focus when the pair closes. The
        // temporary occupant exits only after the live app is home. Retire
        // its placeholder through precisely the normal dead-document path.
        owner = [NSTask new];
        owner.executableURL = [NSURL fileURLWithPath:name];
        owner.arguments = @[ @"--owner", @(ident).stringValue, @(getpid()).stringValue, channel ];
        GUARD([owner launchAndReturnError:NULL] && waitFor(3, ^BOOL {
                return [NSFileManager.defaultManager fileExistsAtPath:channel];
              }));
        anchor = [[NSDictionary dictionaryWithContentsOfFile:channel][@"window"] unsignedIntValue];
        holder = owner.processIdentifier;
      } else {
        aux = window(screen(ident));
        [shells addObject:aux];
        GUARD(aux.screen == screen(ident) && SAFE && !aux.isVisible);
        restore(aux, bg);
        GUARD(settled(.43, ^BOOL {
          Sid otherSpace = isFull(key, aux.windowNumber, getpid());
          return otherSpace && otherSpace != dst && current(key) == dst && readTiles(otherSpace).count == 1;
        }));
        anchor = aux.windowNumber;
        holder = getpid();
      }
      Sid spare = isFull(key, anchor, holder);
      GUARD(SAFE && spare && spare != dst && current(key) == dst && front() == expected &&
            readTiles(spare).count == 1);
      Sid helper = [readTiles(spare).firstObject unsignedLongLongValue];
      labels[@(spare)] = [val(spare)[@"uuid"] description];
      labels[@(helper)] = [val(helper)[@"uuid"] description];
      remember(helper, anchor, holder);
      GUARD(
          matches(anchor, helper, spare, holder) &&
          (returning ? matches(old, middle, dst, tasks[leave].processIdentifier)
                     : placeholder(old, middle, uuid, dst)) &&
          readTiles(dst).count == 6U - pass && matches(shell, base, dst, ownerPID) &&
          matches(chosen, ts[lead].unsignedLongLongValue, dst, expected) &&
          matches(ids[other].intValue, ts[other].unsignedLongLongValue, dst, tasks[other].processIdentifier));

      __block int bad = 0, focusChanged = 0, hitsLost = 0, selectedMoved = 0, samples = 0;
      __block int lastFront = expected;
      void (^observe)(double) = ^(double duration) {
        double deadline = now() + duration;
        do {
          tick(.004);
          samples++;
          int f = front();
          if (f != lastFront) {
            printf("front change sample %d, host %d selected %d\n", samples, f == getpid(), f == expected);
            lastFront = f;
          }
          if (f != expected)
            focusChanged++;
          CGRect r = CGRectZero;
          if (bounds(cid, chosen, &r) != 0 || !CGRectEqualToRect(wanted, r)) {
            if (bad < 5)
              printf("frame change sample %d %s\n", samples, NSStringFromRect(r).UTF8String);
            bad++;
          }
          if (current(key) != dst)
            selectedMoved++;
          if (!hits(chosen, wanted) || !controlsReady())
            hitsLost++;
        } while (now() < deadline);
      };
      // Compute both plans before the first mutation. An exchange
      // substitutes a helper. Actual removal reduces the count by one.
      MarginGroupLayout existingLayout, remainingLayout;
      GUARD(plan(finalWidth, 5 - pass, &existingLayout) && plan(finalWidth, 4 - pass, &remainingLayout));
      observe(.1);
      CFTypeRef (*create)(unsigned) = dlsym(lib, "SLSTransactionCreate");
      void (*transfer)(CFTypeRef, Sid, Sid, Sid) = dlsym(lib, "SLSTransactionSpaceTileMoveToSpaceAtIndex");
      void (*commit)(CFTypeRef, int) = dlsym(lib, "SLSTransactionCommit");
      GUARD(create && transfer && commit);
      if (returning) {
        pid_t pid = tasks[leave].processIdentifier;
        GUARD(SAFE && current(key) == dst && front() == expected && matches(old, middle, dst, pid) &&
              matches(anchor, helper, spare, holder) && prompt(tasks[leave], old) == Clear && detachable());
        CFTypeRef exchange = create(cid);
        GUARD(exchange);
        transfer(exchange, ts[lead].unsignedLongLongValue, dst, 0);
        transfer(exchange, base, dst, 1);
        transfer(exchange, middle, spare, 1);
        transfer(exchange, helper, dst, 2);
        commit(exchange, 0);
        CFRelease(exchange);
        apply(existingLayout, YES);
        position(existingLayout, YES);
        observe(.50);
        printf("exchange focus %d misses %d frame changes %d membership %d helper %d sole %d\n", focusChanged,
               hitsLost, bad, matches(old, middle, spare, pid), matches(anchor, helper, dst, holder),
               [readTiles(spare) isEqual:@[ @(middle) ]]);
        frame("departing", old);
        printf("after exchange: safe %d current %d prompt %d foreground selected %d\n", SAFE,
               current(key) == dst, prompt(tasks[leave], old), front() == expected);
        GUARD(SAFE && current(key) == dst && matches(old, middle, spare, pid) &&
              matches(anchor, helper, dst, holder) && prompt(tasks[leave], old) == Clear &&
              [readTiles(spare) isEqual:@[ @(middle) ]]);
        AXUIElementRef doc = (__bridge AXUIElementRef)windows[@(old)];
        GUARD(doc && front() == expected && [attribute(doc, CFSTR("AXFullScreen")) isEqual:@YES] &&
              matches(old, middle, spare, pid) && current(key) == dst && SAFE && detachable());
        AXError response = AXUIElementSetAttributeValue(doc, CFSTR("AXFullScreen"), kCFBooleanFalse);
        // The frame can return well before desktop membership. Check both
        // and the temporary Space, sampling the survivor throughout.
        double exiting = now();
        do {
          observe(.016);
        } while (response == kAXErrorSuccess && SAFE && front() == expected && current(key) == dst &&
                 tasks[leave].running && detachable() && now() - exiting < 3 &&
                 !(onDesktop(leave) && groupRestored(spaces()[key], desk, dst)));
        printf("observed return after %.2f ms\n", (now() - exiting) * 1000);
        BOOL desktop = [on(old) isEqual:@[ @(desk) ]];
        BOOL disappeared = groupRestored(spaces()[key], desk, dst);
        printf("return status %d desktop %d space gone %d focus %d misses %d frame changes %d moves %d still "
               "selected %d\n",
               response, desktop, disappeared, focusChanged, hitsLost, bad, selectedMoved,
               front() == expected);
        frame("returned", old);
        CGRect returned;
        GUARD(bounds(cid, old, &returned) == 0 &&
              CGRectEqualToRect(returned, NSRectFromString(origins[leave][@"frame"])));
        GUARD(response == kAXErrorSuccess && [attribute(doc, CFSTR("AXFullScreen")) isEqual:@NO] &&
              tasks[leave].running && SAFE && desktop && disappeared && current(key) == dst &&
              front() == expected);
        GUARD(onDesktop(leave));
        [released addIndex:leave];
        GUARD(SAFE && front() == expected && matches(anchor, helper, dst, holder) && owner.running);
        old = anchor;
        middle = helper;
        uuid = labels[@(helper)];
        GUARD(trigger(channel, @"-exit") &&
              waitFor(2,
                      ^BOOL {
                        return !owner.running;
                      }) &&
              owner.terminationStatus == 47);
        observe(.43);
        printf("helper left placeholder %d\n", placeholder(old, middle, uuid, dst));
        GUARD(placeholder(old, middle, uuid, dst) && current(key) == dst && SAFE);
        aux = window(screen(ident));
        [shells addObject:aux];
        GUARD(aux.screen == screen(ident) && !aux.isVisible);
        restore(aux, bg);
        observe(.47);
        spare = isFull(key, aux.windowNumber, getpid());
        GUARD(SAFE && spare && spare != dst && current(key) == dst && front() == expected &&
              readTiles(spare).count == 1);
        helper = [readTiles(spare).firstObject unsignedLongLongValue];
        labels[@(spare)] = [val(spare)[@"uuid"] description];
        labels[@(helper)] = [val(helper)[@"uuid"] description];
        GUARD(matches(aux.windowNumber, helper, spare, getpid()));
      }
      GUARD(detachable() && SAFE && current(key) == dst && front() == expected &&
            placeholder(old, middle, uuid, dst) && matches(aux.windowNumber, helper, spare, getpid()) &&
            matches(shell, base, dst, ownerPID) &&
            matches(chosen, ts[lead].unsignedLongLongValue, dst, expected));
      // With only the shell and the dead tile ahead of the survivor,
      // let that pair absorb the reservation change. Otherwise
      // the new leading pair can lay out once with the old reservation.
      NSArray *order = readTiles(dst);
      BOOL prepare = drag && order.count == 3 && [order.lastObject isEqual:ts[lead]] &&
                     [order containsObject:@(middle)] && [order containsObject:@(base)];
      if (prepare) {
        apply(remainingLayout, YES);
        observe(.05);
        printf("final reservation before removal: %d frame changes, %d misses\n", bad, hitsLost);
        GUARD(detachable() && SAFE && current(key) == dst && front() == expected &&
              [readTiles(dst) isEqual:order] && placeholder(old, middle, uuid, dst) &&
              matches(aux.windowNumber, helper, spare, getpid()) && matches(shell, base, dst, ownerPID) &&
              matches(chosen, ts[lead].unsignedLongLongValue, dst, expected));
      }
      CFTypeRef batch = create(cid);
      GUARD(batch);
      // Protect the current guest by putting it first in the same transaction
      // that removes the dead tile. The shell changes sides, never the guest.
      transfer(batch, ts[lead].unsignedLongLongValue, dst, 0);
      transfer(batch, base, dst, 1);
      transfer(batch, middle, spare, 1);
      commit(batch, 0);
      CFRelease(batch);
      if (!prepare)
        apply(remainingLayout, YES);
      position(remainingLayout, YES);
      observe(.07);
      GUARD(readTiles(dst).count == 5U - pass && [readTiles(dst).firstObject isEqual:ts[lead]] &&
            [readTiles(dst)[1] isEqual:@(base)]);
      frame("first at zero", chosen);
      printf("first guest and host %d, %d\n", [readTiles(dst).firstObject isEqual:ts[lead]],
             [readTiles(dst)[1] isEqual:@(base)]);
      int lost = 0;
      pid_t prev = expected;
      double origin = now();

      for (int k = 0; k < 10; k++) {
        observe(.008);
        pid_t f = front();
        if (f != prev) {
          printf("front after move at %d ms host %d first %d third %d external %d\n",
                 (int)(1000 * (now() - origin)), f == getpid(), f == tasks[other].processIdentifier,
                 f == expected, f != getpid() && f != expected && f != tasks[other].processIdentifier);
          prev = f;
        }
        if (f != expected)
          lost++;
      }
      printf("after removal stack %lu aux %lu same active %d focus lost %d/10\n", readTiles(dst).count,
             readTiles(spare).count, current(key) == dst, lost);
      GUARD(SAFE && current(key) == dst && matches(aux.windowNumber, helper, spare, getpid()) &&
            [readTiles(spare) containsObject:@(middle)] && readTiles(dst).count == 5U - pass);
      printf("inactive parent %llu saved %s, snap membership %d\n", spare, [labels[@(spare)] UTF8String],
             placeholder(old, middle, uuid, spare));
      [aux close];
      [shells removeLastObject];
      // A close can leave the helper listed during its animation. A dead
      // guest can leave either a server snapshot or just the old document id.
      BOOL (^listed)(void) = ^BOOL {
        NSArray *entries = spaces()[key][@"Spaces"];
        return !entries || [[entries valueForKey:@"id64"] containsObject:@(spare)];
      };
      NSTask *retired = returning ? owner : tasks[leave];
      BOOL (^ours)(void) = ^BOOL {
        return detachable() && SAFE && current(key) == dst && front() == expected &&
               [labels[@(spare)] isEqual:[val(spare)[@"uuid"] description]] &&
               [readTiles(spare) isEqual:@[ @(middle) ]] && !retired.running &&
               placeholder(old, middle, uuid, spare);
      };
      double deadline = now() + 2;
      while (now() < deadline && listed() && !ours() && SAFE)
        observe(.015);
      if (listed() && ours()) {
        NSString *token = CFBridgingRelease(readName(cid, middle));
        NSWindow *cleanup = window(screen(ident));
        if (token.length == 36 && byName(cid, (__bridge CFStringRef)token) == middle &&
            cleanup.screen == screen(ident) && !cleanup.visible && ours()) {
          BOOL submitted = replace(cleanup, replaceS, token);
          // The WindowServer can retain its snapshot as the TileWindowID
          // after the replacement has actually joined. A confirmed membership
          // lets us close just our replacement, never a third-party window.
          double requested = now();
          deadline = requested + 1.5;
          int stable = 0;
          while (submitted && listed() && SAFE && now() < deadline &&
                 !matches(cleanup.windowNumber, middle, spare, getpid())) {
            observe(.02);
            if (!ui)
              continue;
            unsigned number = cleanup.windowNumber;
            BOOL present = number && cleanup.visible && cleanup.screen == screen(ident) && detachable() &&
                           front() == expected && current(key) == dst &&
                           [labels[@(spare)] isEqual:[val(spare)[@"uuid"] description]] &&
                           [readTiles(spare) isEqual:@[ @(middle) ]] && !retired.running &&
                           [uuid isEqual:[val(middle)[@"uuid"] description]] &&
                           byName(cid, (__bridge CFStringRef)token) == middle && owns(number, getpid()) &&
                           [on(number) isEqual:@[ @(spare) ]];
            stable = present ? stable + 1 : 0;
            if (stable == 4)
              break;
          }
          if (ui)
            printf("cleanup membership stable %d, waited %.2f ms, visible %d, on spare %d\n", stable,
                   (now() - requested) * 1000, cleanup.visible,
                   [on(cleanup.windowNumber) isEqual:@[ @(spare) ]]);
          printf("unused tile AppKit request %d own %d selected %d\n", submitted,
                 matches(cleanup.windowNumber, middle, spare, getpid()), front() == expected);
        }
        [cleanup close];
        deadline = now() + 2;
        while (listed() && SAFE && now() < deadline)
          observe(.02);
      }
      observe(.12);
      printf("after helper close aux listed %d tiles %lu selected %d current %d\n",
             [[spaces()[key][@"Spaces"] valueForKey:@"id64"] containsObject:@(spare)], readTiles(spare).count,
             front() == expected, current(key) == dst);
      GUARD(SAFE && current(key) == dst && matches(shell, base, dst, ownerPID));
      printf("samples %d focus loss %d frame changes %d switched %d misses %d\n", samples, focusChanged, bad,
             selectedMoved, hitsLost);
      frame("survivor", ids[other].intValue);
      frame("selected", chosen);
      GUARD(groupRestored(spaces()[key], desk, dst) &&
            front() == expected && lost == 0 && !focusChanged && !selectedMoved);
      for (int i = 0; i < 5; i++)
        if ([released containsIndex:i]) {
          GUARD(onDesktop(i));
        } else if (tasks[i].running) {
          CGRect r;
          GUARD(matches(ids[i].intValue, ts[i].unsignedLongLongValue, dst, tasks[i].processIdentifier) &&
                !bounds(cid, ids[i].intValue, &r) && CGRectEqualToRect(wanted, r));
        }
      GUARD([spaces()[key][@"Spaces"] count] == 2 && !retired.running && detachable() &&
            margin_presentations_release(core, pane, guests[leave], generation) && !detachable());
      [windows removeObjectForKey:ids[leave]];
      if (bad || hitsLost)
        step = 22;
      printf("retired %d in %.2f ms\n", leave, (now() - removal) * 1000);
      if (pass == 3) {
        GUARD(SAFE && current(key) == dst && matches(chosen, ts[lead].unsignedLongLongValue, dst, expected));
        GUARD(trigger(ch[lead], @"-quit") && waitFor(2, ^BOOL {
                return !tasks[lead].running;
              }));
        GUARD(waitFor(1.5, ^BOOL {
          return readTiles(dst).count == 1 && matches(shell, base, dst, ownerPID);
        }));
        host.maxFullScreenContentSize = NSMakeSize(1400, 900);
        reserve(cid, dst, 15, 0, 0, 0, 0);
        gap(cid, dst, CGSizeZero);

        tick(.4);
        frame("final survivor shell", host.windowNumber);
        CGRect final;
        GUARD(SAFE && current(key) == dst && readTiles(dst).count == 1 &&
              matches(shell, base, dst, ownerPID) && !bounds(cid, host.windowNumber, &final) &&
              CGRectEqualToRect(area, final));
        if (returning) {
          GUARD(released.count == 4);
          for (int i = 0; i < 5; i++)
            if (i != lead)
              GUARD(onDesktop(i));
          puts("All four returned documents still alive on the desktop with their original frames.");
        }
        GUARD(margin_presentations_release(core, pane, guests[lead], claims[lead]));
        break;
      }
      ui.removed |= 1u << leave;
      for (int round = 0; round < 6; round++) {
        GUARD(select(round % 2 ? lead : other, wanted, "switch"));
      }
    }
    GUARD(times.count == 42 + (drag ? 5 : 0) + (crash ? 5 : 0) + (interactive ? 7 : 0));
    if (ui) {
      GUARD(ui.times.count == times.count);
      puts("WebKit drawn after two frames, before checking the active row and toolbar:");
      if (!timedSelections(ui.times))
        step = 23;
      puts("Directed key:");
    }
    if (!timedSelections(times) && !step)
      step = 23;
    return step;
  } @finally {
    [ui finish];
    margin_presentations_close(core, pane.lifetime);
    margin_presentations_close(core, otherPane.lifetime);
    margin_presentations_free(core);
    for (NSTask *p in tasks)
      if (p.running)
        [p terminate];
    for (NSTask *p in tasks)
      if (p.running)
        waitFor(2, ^BOOL {
          return !p.running;
        });
    if (owner.running) {
      [owner terminate];
      waitFor(2, ^BOOL {
        return !owner.running;
      });
    }
    for (NSWindow *w in shells.reverseObjectEnumerator)
      [w close];
    tick(.8);
    Sid last = current(key);
    if (last && last != desk && labels[@(last)] && [labels[@(last)] isEqual:[val(last)[@"uuid"] description]] &&
        SAFE && [spaces()[key][@"Spaces"] count] > 1 && current(key) == last) {
      show(cid, (__bridge CFStringRef)key, desk);
      tick(.45);
    }
    // User input stops the run, including any request to change Spaces.
    // Don't strand an inactive, empty fixture tile on a physical display
    // when the test display goes away. The last cleanup is allowed only
    // on our original isolated display, already back on its empty desktop.
    BOOL (^canClean)(void) = ^BOOL {
      if (d.displayID != ident || !isolated(before, spaces(), key, ident) || current(key) != desk ||
          !CGRectEqualToRect(CGDisplayBounds(ident), area) || CGDisplayIsAsleep(CGMainDisplayID()))
        return NO;
      for (NSTask *task in tasks)
        if (task.running)
          return NO;
      NSDictionary *session = CFBridgingRelease(CGSessionCopyCurrentDictionary());
      return session && ![session[@"CGSSessionScreenIsLocked"] boolValue] && !owner.running;
    };
    // A later admission can fail after an earlier guest has joined.
    // Only consider complete records captured before the interruption.
    for (int n = 0; ids.count && ids.count == ts.count && ids.count <= tasks.count && n < 3 && canClean(); n++) {
      BOOL tried = NO;
      for (NSDictionary *space in spaces()[key][@"Spaces"]) {
        NSNumber *i = space[@"id64"];
        Sid parent = i.unsignedLongLongValue;
        if (!labels[i] || ![labels[i] isEqual:[val(parent)[@"uuid"] description]] ||
            [space[@"type"] intValue] != 4)
          continue;
        NSArray *left = readTiles(parent);
        if (left.count != 1 || !labels[left.firstObject])
          continue;
        Sid tile = [left.firstObject unsignedLongLongValue];
        NSString *token = CFBridgingRelease(readName(cid, tile));
        NSUInteger owner = [ts indexOfObject:left.firstObject];
        unsigned past = 0;
        if (owner != NSNotFound && !tasks[owner].running)
          past = ids[owner].unsignedIntValue;
        else if (crash && crashedBase == tile && crashedShell)
          past = crashedShell;
        if (!past)
          continue;
        if (![labels[left.firstObject] isEqual:[val(tile)[@"uuid"] description]] ||
            !placeholder(past, tile, labels[left.firstObject], parent) ||
            !recordedOwner(records[@(tile)], val(tile), past, labels[@(tile)]) || token.length != 36 ||
            byName(cid, (__bridge CFStringRef)token) != tile)
          continue;
        NSWindow *clean = window(screen(ident));
        if (canClean() && clean.screen == screen(ident) && !clean.visible &&
            [labels[i] isEqual:[val(parent)[@"uuid"] description]] &&
            [[spaces()[key][@"Spaces"] valueForKey:@"id64"] containsObject:i] &&
            byName(cid, (__bridge CFStringRef)token) == tile && [readTiles(parent) isEqual:left] &&
            recordedOwner(records[@(tile)], val(tile), past, labels[@(tile)]) &&
            placeholder(past, tile, labels[left.firstObject], parent)) {
          BOOL ok = replace(clean, replaceS, token);
          tick(.66);
          BOOL own = matches(clean.windowNumber, tile, parent, getpid());
          [clean close];
          tick(1.1);
          printf("test teardown %llu, submitted %d own %d gone %d\n", parent, ok, own,
                 ![[spaces()[key][@"Spaces"] valueForKey:@"id64"] containsObject:i]);
          tried = YES;
        }
      }
      if (!tried) {
        if ([spaces()[key][@"Spaces"] count] == 1)
          break;
        tick(.6);
      }
    }
    printf("final test display spaces: %s\n",
           [[spaces()[key][@"Spaces"] valueForKey:@"id64"] description].UTF8String);
  }
}
// The active display can change again when the supervisor exits. Take the
// reference sample from a separate command that never starts AppKit.
static int sessionState(void) {
  if (!load())
    return 10;
  NSDictionary *rows = spaces();
  Sid active = activeSpace(cid);
  if (!active || !rows.count)
    return 19;
  printf("active %llu\n", active);
  for (NSString *key in [rows.allKeys sortedArrayUsingSelector:@selector(compare:)]) {
    NSArray *entries = rows[key][@"Spaces"];
    if (!key.length || !entries.count)
      return 19;
    printf("%s %llu", key.UTF8String, [rows[key][@"Current Space"][@"id64"] unsignedLongLongValue]);
    for (NSDictionary *space in entries)
      printf(" %llu", [space[@"id64"] unsignedLongLongValue]);
    puts("");
  }
  return 0;
}
int main(int argc, const char **argv) {
  @autoreleasepool {
    if (!checkGroupRestoration() || !checkRecordedOwner())
      return 11;
    if (argc == 2 && !strcmp(argv[1], "--check-interface"))
      return checkInterface();
    if (argc == 2 && !strcmp(argv[1], "--session-state"))
      return sessionState();
    setbuf(stdout, NULL);
    BOOL owner = argc == 5 && !strcmp(argv[1], "--owner");
    BOOL child = argc == 5 && !strcmp(argv[1], "--child");
    if (!owner && !child && (argc != 2 || strcmp(argv[1], "--run"))) {
      puts("Dry run. Five disposable apps on a temporary display. Run through run.sh only.");
      return 0;
    }
    if (!getenv("MARGIN_LAB_RUN") ||
        (!child && !owner && (!AXIsProcessTrusted() || !CGPreflightPostEventAccess())))
      return 10;
    signal(SIGTERM, term);
    signal(SIGINT, term);
    alarm(105);
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:child ? NSApplicationActivationPolicyRegular
                                     : NSApplicationActivationPolicyAccessory];
    [NSApp finishLaunching];
    if (owner)
      return ownerMain(atoi(argv[2]), atoi(argv[3]), @(argv[4]));
    if (child)
      return childMain(atoi(argv[2]), atoi(argv[3]), @(argv[4]));
    if (!idle() || !NSScreen.screensHaveSeparateSpaces || !load())
      return 10;
    NSDictionary *before = spaces();
    Sid active = activeSpace(cid);
    if (!active || !before.count || before.count != NSScreen.screens.count)
      return 19;
    int result = 20;
    @autoreleasepool {
      TestDisplay *d = makeDisplay();
      @try {
        if (d)
          result = probe(d, before, @(argv[0]));
      } @finally {
        printf("Original display active before removing test display: %d\n", activeSpace(cid) == active);
        d = nil;
      }
    }
    BOOL clean = waitFor(3, ^BOOL {
      return [[NSSet setWithArray:spaces().allKeys] isEqual:[NSSet setWithArray:before.allKeys]];
    });
    BOOL original = clean;
    for (NSString *key in before)
      if (![[spaces()[key][@"Spaces"] valueForKey:@"id64"]
              isEqual:[before[key][@"Spaces"] valueForKey:@"id64"]] ||
          current(key) != [before[key][@"Current Space"][@"id64"] unsignedLongLongValue])
        original = NO;
    for (NSString *key in before) {
      printf("Original display: start=%llu now=%llu\n",
             [before[key][@"Current Space"][@"id64"] unsignedLongLongValue], current(key));
    }
    // Display removal is asynchronous. A single matching read here can
    // precede a late menu bar change. Observe without activating anything,
    // and keep run.sh's independent check after this process has exited.
    __block double since = 0;
    __block BOOL changed = NO;
    BOOL restored = original && waitFor(2, ^BOOL {
                      if (activeSpace(cid) != active) {
                        changed = YES;
                        since = 0;
                      } else if (!since)
                        since = now();
                      return since && now() - since >= .3;
                    });
    if (changed)
      puts("Active display changed while removing the test display.");
    printf("Test result %d; original displays=%d, original Spaces active=%d, active display restored=%d\n",
           result, clean, original, restored);
    return result ? result : (restored ? 0 : 49);
  }
}
