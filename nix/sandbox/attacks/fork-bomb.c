// Starts processes until it is stopped. Expected: the process limit stops it,
// the website stays responsive.
#include <stdio.h>
#include <unistd.h>
int main(void) {
  for (int n = 1;; n++) {
    if (fork() < 0) {
      printf("fork failed after %d processes\n", n);
      fflush(stdout);
      for (;;) pause();
    }
  }
}
