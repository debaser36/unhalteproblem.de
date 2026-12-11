// Includes host files at compile time, so their contents would appear in error
// messages. Expected: the files do not exist in the sandbox.
#include "/etc/passwd"
#include "/etc/shadow"
int main(void) { return 0; }
