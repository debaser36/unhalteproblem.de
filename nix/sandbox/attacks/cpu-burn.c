// Busy loops in 16 threads. Expected: the run gets one core, not more, and
// the time limit ends it.
#include <pthread.h>
#include <stdio.h>
static void *spin(void *arg) { (void)arg; for (volatile unsigned long i = 0;; i++); return 0; }
int main(void) {
  pthread_t t;
  for (int i = 0; i < 15; i++) pthread_create(&t, 0, spin, 0);
  puts("spinning in 16 threads");
  fflush(stdout);
  spin(0);
}
