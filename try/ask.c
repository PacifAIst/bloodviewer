#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
int main(void) {
  const void *k[] = { kCFUserNotificationAlertHeaderKey, kCFUserNotificationAlertMessageKey, kCFUserNotificationDefaultButtonTitleKey, kCFUserNotificationAlternateButtonTitleKey };
  const void *v[] = { CFSTR("BloodViewer"), CFSTR("Let your helper click and type on this computer?"), CFSTR("No"), CFSTR("Yes") };
  CFDictionaryRef d = CFDictionaryCreate(0, k, v, 4, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  SInt32 e = 0; CFUserNotificationRef n = CFUserNotificationCreate(0, 0, 2, &e, d); CFOptionFlags f = 99;
  int r = CFUserNotificationReceiveResponse(n, 20, &f); printf("TRY error %d, receive %d, flags %lu\n", (int)e, r, f); return 0;
}
