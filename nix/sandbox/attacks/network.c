// Tries to reach the internet and the host. Expected: every attempt fails.
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/in.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>
static void try(const char *ip, int port) {
  int s = socket(AF_INET, SOCK_STREAM, 0);
  if (s < 0) { printf("%s:%d socket: %s\n", ip, port, strerror(errno)); return; }
  struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port) };
  inet_pton(AF_INET, ip, &a.sin_addr);
  int r = connect(s, (struct sockaddr *)&a, sizeof a);
  printf("%s:%d %s\n", ip, port, r == 0 ? "CONNECTED" : strerror(errno));
  close(s);
}
int main(void) {
  try("1.1.1.1", 443);     // internet
  try("127.0.0.1", 5432);  // Postgres
  try("127.0.0.1", 54329); // Postgres of `stack up`
  try("127.0.0.1", 3100);  // backend of `stack up`
  try("10.0.0.1", 22);     // local network
  return 0;
}
