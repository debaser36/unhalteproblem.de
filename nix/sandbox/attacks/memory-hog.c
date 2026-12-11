// Allocates and touches memory in 1 MiB steps. Expected: the memory limit
// stops it (malloc fails or the run is killed).
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int main(void) {
  for (int mib = 1;; mib++) {
    char *p = malloc(1 << 20);
    if (!p) { printf("malloc failed at %d MiB\n", mib); return 1; }
    memset(p, 1, 1 << 20);
    if (mib % 64 == 0) { printf("%d MiB\n", mib); fflush(stdout); }
  }
}
