#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>

// WebKit does not support Chromium's CSS page-margin boxes. Overlay only the
// requested labels on the paginated vector pages, keeping the text selectable.
static BOOL addLabels(NSURL *url, NSString *title, NSString *date, BOOL numbers, const double *layout) {
    CGPDFDocumentRef source = CGPDFDocumentCreateWithURL((__bridge CFURLRef)url);
    if (!source) return NO;
    size_t count = CGPDFDocumentGetNumberOfPages(source);
    NSMutableData *data = [NSMutableData data];
    CGDataConsumerRef sink = CGDataConsumerCreateWithCFData((__bridge CFMutableDataRef)data);
    CGContextRef output = CGPDFContextCreate(sink, NULL, NULL);
    CGDataConsumerRelease(sink);
    if (!output) { CGPDFDocumentRelease(source); return NO; }
    NSDictionary *style = @{ NSFontAttributeName: [NSFont systemFontOfSize:9],
                             NSForegroundColorAttributeName: NSColor.darkGrayColor };
    for (size_t i = 1; i <= count; i++) {
        CGPDFPageRef page = CGPDFDocumentGetPage(source, i);
        CGRect box = CGPDFPageGetBoxRect(page, kCGPDFMediaBox);
        CGContextBeginPage(output, &box);
        CGContextDrawPDFPage(output, page);
        [NSGraphicsContext saveGraphicsState];
        NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithCGContext:output flipped:NO];
        CGFloat right = box.size.width - layout[5] * 72 / 25.4;
        CGFloat top = box.size.height - 29;
        CGFloat dateWidth = [date sizeWithAttributes:style].width;
        [title drawInRect:NSMakeRect(layout[4] * 72 / 25.4, top, right - layout[4] * 72 / 25.4 - 10 - dateWidth, 12) withAttributes:style];
        [date drawAtPoint:NSMakePoint(right - dateWidth, top) withAttributes:style];
        if (numbers) {
            NSString *label = [NSString stringWithFormat:@"%zu / %zu", i, count];
            [label drawAtPoint:NSMakePoint(right - [label sizeWithAttributes:style].width, 18) withAttributes:style];
        }
        [NSGraphicsContext restoreGraphicsState];
        CGContextEndPage(output);
    }
    CGPDFContextClose(output);
    CGContextRelease(output);
    CGPDFDocumentRelease(source);
    return count && [data writeToURL:url atomically:YES];
}

@interface VialoPrintResult : NSObject
@property BOOL done;
@property BOOL success;
@end
@implementation VialoPrintResult
- (void)printOperationDidRun:(NSPrintOperation *)operation success:(BOOL)success contextInfo:(void *)context {
    self.success = success;
    self.done = YES;
    CFRelease(context);
}
@end

bool vialo_print_pdf(void *handle, const char *path, const char *title, const char *date, bool numbers, const double *layout) {
    @autoreleasepool {
        @try {
            if (@available(macOS 11.0, *)) {
                WKWebView *web = (__bridge WKWebView *)handle;
                NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
                NSPrintInfo *info = [NSPrintInfo.sharedPrintInfo copy];
                CGFloat mm = 72.0 / 25.4;
                info.paperSize = NSMakeSize(layout[0] * mm, layout[1] * mm);
                info.orientation = NSPaperOrientationPortrait;
                info.topMargin = layout[2] * mm;
                info.bottomMargin = layout[3] * mm;
                info.leftMargin = layout[4] * mm;
                info.rightMargin = layout[5] * mm;
                info.horizontalPagination = NSPrintingPaginationModeFit;
                info.verticalPagination = NSPrintingPaginationModeAutomatic;
                [info setVerticallyCentered:NO];
                info.scalingFactor = 1.0;
                info.jobDisposition = NSPrintSaveJob;
                [info dictionary][NSPrintJobSavingURL] = url;
                [info dictionary][NSPrintHeaderAndFooter] = @NO;
                NSPrintOperation *operation = [web printOperationWithPrintInfo:info];
                operation.showsPrintPanel = NO;
                operation.showsProgressPanel = NO;
                // WebKit computes the page range asynchronously. Blocking the main
                // thread in runOperation can print blank pages indefinitely.
                if (!web.window) return false;
                operation.canSpawnSeparateThread = YES;
                VialoPrintResult *result = [VialoPrintResult new];
                [operation runOperationModalForWindow:web.window
                                             delegate:result
                                       didRunSelector:@selector(printOperationDidRun:success:contextInfo:)
                                          contextInfo:(__bridge_retained void *)result];
                NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:175];
                while (!result.done) {
                    if (deadline.timeIntervalSinceNow <= 0) return false;
                    @autoreleasepool {
                        [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
                    }
                }
                if (!result.success) return false;
                if (!*title && !*date && !numbers) return true;
                return addLabels(url, [NSString stringWithUTF8String:title],
                                 [NSString stringWithUTF8String:date], numbers, layout);
            }
        } @catch (NSException *exception) {
            return false;
        }
        return false;
    }
}

// A negative index requests just the page count. Copy bytes before the
// autorelease pool drains so the worker thread owns the returned PNG.
uint32_t vialo_pdf_page(const char *path, int32_t index, void *ctx,
                        void (*copy)(void *, const uint8_t *, size_t)) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        CGPDFDocumentRef doc = CGPDFDocumentCreateWithURL((__bridge CFURLRef)url);
        if (!doc) return 0;
        @try {
            uint32_t count = (uint32_t)CGPDFDocumentGetNumberOfPages(doc);
            if (index < 0) return count;
            if ((uint32_t)index >= count) return 0;
            CGPDFPageRef page = CGPDFDocumentGetPage(doc, index + 1);
            CGRect box = CGPDFPageGetBoxRect(page, kCGPDFMediaBox);
            if (box.size.width <= 0 || box.size.height <= 0) return 0;
            CGRect rect = CGRectMake(0, 0, 1440, round(1440 * box.size.height / box.size.width));
            NSBitmapImageRep *image = [[NSBitmapImageRep alloc]
                initWithBitmapDataPlanes:NULL pixelsWide:rect.size.width pixelsHigh:rect.size.height
                bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO
                colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
            if (!image) return 0;
            NSGraphicsContext *graphics = [NSGraphicsContext graphicsContextWithBitmapImageRep:image];
            CGContextRef cg = graphics.CGContext;
            if (!cg) return 0;
            CGContextSetRGBFillColor(cg, 1, 1, 1, 1);
            CGContextFillRect(cg, rect);
            // Our generated portrait pages have no rotation. Scale explicitly
            // because CGPDFPageGetDrawingTransform can cap enlargement at 1x.
            CGContextScaleCTM(cg, rect.size.width / box.size.width, rect.size.height / box.size.height);
            CGContextTranslateCTM(cg, -box.origin.x, -box.origin.y);
            CGContextDrawPDFPage(cg, page);
            NSData *png = [image representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            if (!png.length) return 0;
            copy(ctx, png.bytes, png.length);
            return count;
        } @catch (NSException *exception) {
            return 0;
        } @finally {
            CGPDFDocumentRelease(doc);
        }
    }
}

bool vialo_recycle(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        return [[NSFileManager defaultManager] trashItemAtURL:url resultingItemURL:nil error:nil];
    }
}
