# The code runner's sandbox (docs/courses/code-runner.md): the toolchain that
# compiles and runs learners' C code, and the gVisor configuration it runs in.
# This is the one definition that the dev shell (`stack sandbox`) and, later,
# the production module use, so what is tested is what is deployed (D44).
#
# Linux only: gVisor needs a Linux kernel.
{ pkgs }:
let
  inherit (pkgs) lib;

  # The toolchain, taken apart. stdenv's gcc is a wrapper; we use its parts
  # but not the wrapper itself (see `cc` below).
  wrapped = pkgs.stdenv.cc;
  gcc = wrapped.cc;
  libc = wrapped.libc;
  binutils = wrapped.bintools.bintools;
  gccLibDir = "${gcc}/lib/gcc/${pkgs.stdenv.hostPlatform.config}/${gcc.version}";

  # gcc without the Nix wrappers, with the flags the wrappers would add
  # written out. The wrappers are wrong for the sandbox for two reasons:
  #
  # - Speed. Starting a process costs about 50 ms in gVisor (1 ms natively),
  #   and the ld wrapper starts one `realpath` per library folder: 49 processes
  #   for hello world, 2.5 s of a 3 s build. Unwrapped it is 7 processes, about
  #   0.5 s in the sandbox.
  # - Hidden flags. The hardening flags add `_FORTIFY_SOURCE`, which warns at
  #   -O0, and `-O2` whenever a build passes no -O. At -O2 gcc deletes unused
  #   allocations (the leak check found nothing) and variables gdb should read.
  #
  # Callers always pass -O themselves. The script itself is one more process
  # start (about 50 ms); the runner can pass `flags` directly instead.
  flags = [
    "-pipe"
    # crt1.o etc. from glibc, libgcc_s and libasan from gcc's lib output, and
    # the real `as` and `ld` instead of the wrapped ones.
    "-B${libc}/lib/"
    "-B${gcc.lib}/lib/"
    "-B${binutils}/bin/"
    "-idirafter"
    "${libc.dev}/include"
    "-idirafter"
    "${gccLibDir}/include-fixed"
    "-L${gccLibDir}"
    "-L${gcc.lib}/lib"
    "-L${libc}/lib"
    "-Wl,-dynamic-linker=${wrapped.bintools.dynamicLinker}"
    "-Wl,-rpath,${libc}/lib"
    "-Wl,-rpath,${gcc.lib}/lib"
  ];

  cc = pkgs.writeTextFile {
    name = "sandbox-cc";
    executable = true;
    destination = "/bin/cc";
    text = ''
      #!${pkgs.bash}/bin/sh
      exec ${gcc}/bin/gcc ${lib.escapeShellArgs flags} "$@"
    '';
  };

  # Runs inside the sandbox: compiles /src/main.c and starts the program.
  # Build output goes to /tmp, which lives only as long as the sandbox.
  buildAndRun = pkgs.writeTextFile {
    name = "sandbox-build-and-run";
    executable = true;
    destination = "/bin/build-and-run";
    text = ''
      #!${pkgs.bash}/bin/bash
      set -u
      sanitizer=-fsanitize=address
      if [ "''${1-}" = --no-asan ]; then sanitizer=; shift; fi
      ${cc}/bin/cc -Wall -Wextra -g -O0 $sanitizer -o /tmp/program /src/main.c || exit 125
      exec /tmp/program "$@"
    '';
  };

  # Everything the sandbox may see. Its closure is mounted read-only, and
  # nothing else of /nix/store or the host is visible. gdb brings Python, so
  # this is about 60 store paths and 690 MB.
  contents = [
    cc
    buildAndRun
    gcc
    gcc.lib
    libc
    libc.dev
    binutils
    pkgs.gdb
    pkgs.bash
    pkgs.coreutils
  ];
  closure = pkgs.closureInfo { rootPaths = contents; };

  # The OCI configuration for `runsc run`, without the parts that change per
  # run: the command and the folder with the learner's files (mounted at
  # /src). The root filesystem is an empty, read-only folder.
  configTemplate = pkgs.runCommand "sandbox-config.json" { nativeBuildInputs = [ pkgs.jq ]; } ''
    # There is no /bin/sh. SHELL is for gdb, which starts programs through a
    # shell unless told `set startup-with-shell off` (one process less).
    jq -n --rawfile paths ${closure}/store-paths --arg path "${lib.makeBinPath contents}" \
      --arg shell "${pkgs.bash}/bin/bash" '{
      ociVersion: "1.0.0",
      process: {
        user: { uid: 65534, gid: 65534 },
        cwd: "/tmp",
        args: [],
        env: [ "PATH=\($path)", "SHELL=\($shell)", "HOME=/tmp", "TMPDIR=/tmp" ],
        noNewPrivileges: true
      },
      root: { path: "rootfs", readonly: true },
      hostname: "sandbox",
      mounts: (
        [
          { destination: "/proc", type: "proc", source: "proc" },
          { destination: "/tmp", type: "tmpfs", source: "tmpfs", options: [ "size=64m", "mode=1777" ] }
        ]
        + ($paths | split("\n") | map(select(length > 0))
           | map({ destination: ., type: "bind", source: ., options: [ "rbind", "ro" ] }))
      ),
      linux: {
        namespaces: [
          { type: "pid" }, { type: "network" }, { type: "ipc" }, { type: "uts" }, { type: "mount" }
        ]
      }
    }' > $out
  '';

  # `sandbox file.c`: runs one file in the sandbox with the limits of one run,
  # as a normal user. The prototype of the runner (`stack sandbox` calls it).
  # systemd-run comes from the host, so that it matches the running systemd.
  sandbox = pkgs.writeShellApplication {
    name = "sandbox";
    runtimeInputs = [
      pkgs.gvisor
      pkgs.jq
      pkgs.coreutils
      pkgs.bash
    ];
    runtimeEnv.SANDBOX_CONFIG = configTemplate;
    runtimeEnv.SANDBOX_BUILD_AND_RUN = "${buildAndRun}/bin/build-and-run";
    text = builtins.readFile ./sandbox.sh;
  };
in
{
  inherit
    cc
    flags
    contents
    closure
    configTemplate
    sandbox
    ;
}
