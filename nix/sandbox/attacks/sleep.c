// Waits forever without using CPU. Expected: the time limit ends it.
#include <unistd.h>
int main(void) { for (;;) pause(); }
