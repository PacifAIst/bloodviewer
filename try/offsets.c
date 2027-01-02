#include <stdio.h>
#include <stddef.h>
#include <sys/types.h>
#include <sys/socket.h>
#include <sys/socketvar.h>
#include <sys/sysctl.h>
#include <netinet/in.h>
#include <netinet/in_pcb.h>
#include <netinet/tcp.h>
#include <netinet/tcp_var.h>
#include <arpa/inet.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
int main(void) {
  printf("TRY xinpgen %zu, xtcpcb64 %zu, len at %zu\n", sizeof(struct xinpgen), sizeof(struct xtcpcb64), offsetof(struct xtcpcb64, xt_len));
  printf("TRY fport %zu lport %zu\n", offsetof(struct xtcpcb64, xt_inpcb.inp_fport), offsetof(struct xtcpcb64, xt_inpcb.inp_lport));
  printf("TRY faddr %zu laddr %zu vflag %zu\n", offsetof(struct xtcpcb64, xt_inpcb.inp_dependfaddr), offsetof(struct xtcpcb64, xt_inpcb.inp_dependladdr), offsetof(struct xtcpcb64, xt_inpcb.inp_vflag));
  printf("TRY uid %zu\n", offsetof(struct xtcpcb64, xt_inpcb.xi_socket.so_uid));
  // A connection of our own, found again in the list.
  int l = socket(AF_INET, SOCK_STREAM, 0); struct sockaddr_in a = { .sin_family = AF_INET, .sin_addr.s_addr = htonl(INADDR_LOOPBACK) }; socklen_t n = sizeof a;
  bind(l, (void *)&a, sizeof a); listen(l, 1); getsockname(l, (void *)&a, &n);
  int c = socket(AF_INET, SOCK_STREAM, 0); connect(c, (void *)&a, sizeof a); struct sockaddr_in m; n = sizeof m; getsockname(c, (void *)&m, &n);
  size_t size = 0; if (sysctlbyname("net.inet.tcp.pcblist64", NULL, &size, NULL, 0)) perror("TRY size");
  size += 100000; char *buf = malloc(size); if (sysctlbyname("net.inet.tcp.pcblist64", buf, &size, NULL, 0)) perror("TRY list");
  printf("TRY bytes %zu, first length %u, looking for local %u foreign %u\n", size, *(unsigned *)buf, ntohs(m.sin_port), ntohs(a.sin_port));
  int records = 0; for (char *p = buf + *(unsigned *)buf; p + 4 < buf + size; p += *(unsigned *)p) { struct xtcpcb64 *x = (void *)p; if (x->xt_len <= sizeof(struct xinpgen)) break; records++;
    if (x->xt_inpcb.inp_lport == m.sin_port && x->xt_inpcb.inp_fport == a.sin_port) printf("TRY found: uid %u, we are %u, length %u, laddr %08x faddr %08x\n", x->xt_inpcb.xi_socket.so_uid, getuid(), x->xt_len, x->xt_inpcb.inp_dependladdr.inp46_local.ia46_addr4.s_addr, x->xt_inpcb.inp_dependfaddr.inp46_foreign.ia46_addr4.s_addr); }
  printf("TRY records %d\n", records); return 0;
}
