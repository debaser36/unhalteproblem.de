// Writes to /tmp until it fails. Expected: the size of /tmp stops it.
#include <stdio.h>
#include <string.h>
int main(void) {
  static char block[1 << 20];
  memset(block, 1, sizeof block);
  FILE *f = fopen("/tmp/fill", "w");
  if (!f) { perror("fopen"); return 1; }
  long mib = 0;
  while (fwrite(block, sizeof block, 1, f) == 1 && fflush(f) == 0) mib++;
  printf("wrote %ld MiB before failing\n", mib);
  return 0;
}
