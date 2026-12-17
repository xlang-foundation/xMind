#import <PDFKit/PDFKit.h>
#include <string>
namespace agentflow {
std::string browser_pdf_text(const std::string &encoded) {
  @autoreleasepool {
    if (encoded.size() > 12 * 1024 * 1024)
      return {};
    NSString *source = [[NSString alloc] initWithBytes:encoded.data()
                                                length:encoded.size()
                                              encoding:NSASCIIStringEncoding];
    NSData *bytes = [[NSData alloc] initWithBase64EncodedString:source
                                                        options:0];
    if (!bytes || bytes.length < 5 || memcmp(bytes.bytes, "%PDF-", 5) != 0)
      return {};
    PDFDocument *doc = [[PDFDocument alloc] initWithData:bytes];
    if (!doc || doc.isLocked || !doc.allowsCopying)
      return {};
    NSMutableString *text = [NSMutableString string];
    for (NSUInteger i = 0; i < doc.pageCount && i < 50 && text.length < 12000;
         ++i) {
      NSString *page = [doc pageAtIndex:i].string;
      if (page.length)
        [text appendFormat:@"%@\n", page];
    }
    return std::string(text.UTF8String ?: "").substr(0, 12000);
  }
}
} // namespace agentflow
