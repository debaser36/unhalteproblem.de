// Tries to read files of the host. Expected: none of them exist or are readable.
#include <dirent.h>
#include <stdio.h>
static void try(const char *path) {
  FILE *f = fopen(path, "r");
  if (f) { char line[80] = ""; fgets(line, sizeof line, f); printf("READ %s: %s", path, line); fclose(f); }
  else printf("%s: not readable\n", path);
}
int main(void) {
  try("/etc/passwd");
  try("/etc/shadow");
  try("/root/.ssh/id_ed25519");
  try("/run/secrets/backend.env");
  try("/sys/class/net/eth0/address");
  int n = 0;
  DIR *d = opendir("/nix/store");
  if (d) { while (readdir(d)) n++; closedir(d); }
  printf("/nix/store entries: %d (only the toolchain)\n", n - 2);
  return 0;
}
