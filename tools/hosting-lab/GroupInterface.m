// Included only by the disposable lab. Real bundled page, synthetic library,
// nonpersistent WebKit storage and no access to browser or Margin session data.
#import <WebKit/WebKit.h>

@interface LabInterface : NSObject <WKScriptMessageHandlerWithReply>
@property(strong) WKWebView *view;
@property(strong) NSPanel *panel;
@property(strong) NSDictionary *hello, *insets;
@property int width, grip;
@property unsigned removed;
@property(strong) NSMutableArray<NSNumber *> *times;
@property BOOL ready, failed, probing;
@property NSInteger sent, drawn;
@property BOOL offscreen;
@property BOOL dragDone;
@property double edgeAt;
@property double started;
@end

@implementation LabInterface
- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message
                 replyHandler:(void (^)(id, NSString *))reply {
  NSDictionary *body = message.body;
  NSString *op = body[@"op"];
  if ([op isEqual:@"layout"]) {
    self.insets = body[@"geometry"][@"insets"];
    self.edgeAt = now();
  }
  if ([op isEqual:@"hello"])
    return reply(self.hello, nil);
  if ([op isEqual:@"ready"])
    self.ready = YES;
  if ([op isEqual:@"send"])
    return reply(@"{\"ok\":true,\"result\":{}}", nil);
  if ([op isEqual:@"cover"])
    return reply(@YES, nil);
  if ([op isEqual:@"drawn"] && self.sent && [body[@"seq"] integerValue] == self.sent &&
      self.sent != self.drawn) {
    if (!self.probing)
      [self.times addObject:@((now() - self.started) * 1000)];
    self.drawn = self.sent;
  }
  if ([op isEqual:@"log"] && [body[@"level"] isEqual:@"error"]) {
    NSLog(@"Interface error: %@", body[@"text"]);
    self.failed = YES;
  }
  reply(nil, nil);
}
- (BOOL)start:(NSRect)area {
  NSString *dir = NSProcessInfo.processInfo.environment[@"MARGIN_LAB_INTERFACE"];
  if (!dir.length)
    return NO;
  NSData *data = [NSData dataWithContentsOfFile:[dir stringByAppendingPathComponent:@"fixture.json"]];
  if (!data)
    return NO;
  self.hello = [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL];
  if (!self.hello)
    return NO;
  self.times = [NSMutableArray array];
  self.panel = controls(area);
  self.panel.ignoresMouseEvents = YES;
  self.panel.opaque = NO;
  self.panel.backgroundColor = NSColor.clearColor;
  WKWebViewConfiguration *cfg = [WKWebViewConfiguration new];
  cfg.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
  [cfg.userContentController addScriptMessageHandlerWithReply:self
                                                 contentWorld:WKContentWorld.pageWorld
                                                         name:@"margin"];
  self.view = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, area.size.width, area.size.height)
                                 configuration:cfg];
  [self.view setValue:@NO forKey:@"drawsBackground"];
  self.view.underPageBackgroundColor = NSColor.clearColor;
  self.panel.contentView = self.view;
  [self.panel orderFrontRegardless];
  NSURL *root = [NSURL fileURLWithPath:dir isDirectory:YES];
  double loading = now();
  [self.view loadFileURL:[root URLByAppendingPathComponent:@"overlay.html"] allowingReadAccessToURL:root];
  if (!waitFor(5, ^BOOL { return self.ready || self.failed; }) || self.failed)
    return NO;
  if (self.offscreen)
    return YES;
  // Match MarginWindowController.probeFirstFrame. Ready only means the
  // bridge is listening. Require a drawn page before the first interaction.
  // No selection, activation or input is sent during this startup probe.
  self.probing = YES;
  self.sent++;
  double ready = now();
  [self.view callAsyncJavaScript:@"marginApp.receive(JSON.stringify({type:'pageState',state,seq}));"
                       arguments:@{@"state": self.hello[@"pageState"], @"seq": @(self.sent)}
                         inFrame:nil inContentWorld:WKContentWorld.pageWorld
               completionHandler:^(id result, NSError *error) {
                 (void)result;
                 if (error)
                   self.failed = YES;
               }];
  BOOL drawn = waitFor(1.5, ^BOOL { return self.drawn == self.sent || self.failed; });
  self.probing = NO;
  printf("interface startup: ready %.2f ms, first draw %.2f ms from load\n",
         (ready - loading) * 1000, (now() - loading) * 1000);
  return drawn && !self.failed && self.drawn == self.sent && self.times.count == 0;
}
- (void)finish {
  [self.view.configuration.userContentController removeScriptMessageHandlerForName:@"margin"
                                                                      contentWorld:WKContentWorld.pageWorld];
  [self.panel close];
}
- (void)select:(int)index width:(int)width started:(double)started {
  self.started = started;
  self.sent++;
  self.width = width;
  NSString *push = @"const s = state; for (const t of Object.values(s.openTabs.tabs)) { if "
                   @"(removed & (1 << (t.id-11))) {delete s.openTabs.tabs[t.id]; delete "
                   @"s.openTabs.tabSpace[t.id];} else t.active = t.id === tab; }"
                    "s.settings.themes.arcadia.sidebarWidth = width;"
                    "marginApp.receive(JSON.stringify({type:'hostedFrame',rect:[width,40,1392-width,852]}));"
                    "marginApp.receive(JSON.stringify({type:'state',state:s,seq}));";
  [self.view callAsyncJavaScript:push
                       arguments:@{
                         @"state" : self.hello[@"state"],
                         @"seq" : @(self.sent),
                         @"tab" : @(index + 11),
                         @"width" : @(width),
                         @"removed" : @(self.removed)
                       }
                         inFrame:nil
                  inContentWorld:WKContentWorld.pageWorld
               completionHandler:^(id result, NSError *error) {
                 (void)result;
                 if (error) {
                   NSLog(@"Interface push failed: %@", error);
                   self.failed = YES;
                 }
               }];
}
// Drive the same pointer events as MarginWindowController.devDrag. Keep
// them inside this page, even if another app takes keyboard focus.
- (void)dragBy:(int)dx frames:(int)frames {
  self.dragDone = NO;
  NSString *script = @"const h = document.querySelector('[m-resize]');"
                      "const r = h.getBoundingClientRect(), x = r.left+r.width/2, y = r.top+r.height/2;"
                      "const ev = (type, offset, buttons) => h.dispatchEvent(new PointerEvent(type, {"
                      "bubbles:true, cancelable:true, composed:true, button:0, buttons, clientX:x+offset,"
                      "clientY:y, pointerId:7, isPrimary:true}));"
                      "ev('pointerdown',0,1);"
                      "for(let i=1; i<=frames; i++) { await new Promise(requestAnimationFrame);"
                      "ev('pointermove',dx*i/frames,1); }"
                      "ev('pointerup',dx,0);";
  [self.view callAsyncJavaScript:script
                       arguments:@{@"dx" : @(dx), @"frames" : @(frames)}
                         inFrame:nil
                  inContentWorld:WKContentWorld.pageWorld
               completionHandler:^(id result, NSError *error) {
                 (void)result;
                 if (error) {
                   NSLog(@"Sidebar drag failed: %@", error);
                   self.failed = YES;
                 }
                 self.dragDone = YES;
               }];
}
- (BOOL)matches:(int)index {
  if (self.failed || (!self.offscreen && self.drawn != self.sent)) {
    NSLog(@"Interface missed frame %ld, last drawn %ld", self.sent, self.drawn);
    return NO;
  }
  __block BOOL done = NO, valid = NO;
  NSString *read =
      @"const rows = document.querySelectorAll('.tab.active[data-tab-id]');"
       "const row=rows[0], bar=document.querySelector('m-page-toolbar .m-tool-title');"
       "const r=bar?.getBoundingClientRect(), b=row?.getBoundingClientRect();"
       "return {count:rows.length, id:row?.dataset.tabId, title:row?.querySelector('.title')?.textContent,"
       "address:bar?.textContent, visible:!!(r?.width && r?.height && b?.width && b?.height ), "
       "hidden:document.hidden, gripRight:document.querySelector('[m-resize]')?.getBoundingClientRect()?.right,"
       "total:document.querySelectorAll('.tab[data-tab-id]').length, "
       "sidebar:document.querySelector('.margin-sidebar')?.getBoundingClientRect()?.width};";
  [self.view callAsyncJavaScript:read
                       arguments:@{}
                         inFrame:nil
                  inContentWorld:WKContentWorld.pageWorld
               completionHandler:^(id report, NSError *error) {
                 NSString *title = [NSString stringWithFormat:@"Document %d", index + 1];
                 NSString *url = [NSString stringWithFormat:@"app://test.margin.doc%d", index + 1];
                 self.grip = MAX(0, (int)floor([report[@"gripRight"] doubleValue]) - self.width);
                 valid = !error && [report[@"sidebar"] intValue] == self.width &&
                         [report[@"total"] intValue] == 5 - __builtin_popcount(self.removed) &&
                         [report[@"count"] intValue] == 1 && [report[@"id"] intValue] == index + 11 &&
                         [report[@"title"] isEqual:title] && [report[@"address"] isEqual:url] &&
                         [report[@"visible"] boolValue] && (self.offscreen || ![report[@"hidden"] boolValue]);
                 if (!valid)
                   NSLog(@"Interface %ld %@ %@", self.sent, report, error);
                 done = YES;
               }];
  if (!waitFor(.5,
               ^BOOL {
                 return done;
               }) ||
      !valid)
    return NO;
  if (self.offscreen)
    return YES;
  return [self.insets isEqual:@{@"top" : @40, @"bottom" : @8, @"left" : @(self.width), @"right" : @8}];
}
@end
