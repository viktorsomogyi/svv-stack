# HV-13: use the proxy address as destination of the generated PROXY header

## Bug description the run worked from

ID HV-13. Decide on your own: no user is present (headless run). Bug: pulsar-proxy/src/main/java/org/apache/pulsar/proxy/server/DirectProxyHandler.java:231-241 writeHAProxyMessage(): in the branch where the client sent no PROXY header, `InetSocketAddress proxyAddress = (InetSocketAddress) inboundChannel.remoteAddress();` (line 236) is the same as clientAddress, so the generated PROXY protocol header has destination == source (client ip:port). Per the HAProxy PROXY protocol spec (destination = address the client connected to, i.e. the proxy) and the variable name, it should be the proxy's address; the guard on line 232 checks outboundChannel.localAddress() which is never used. Verified end-to-end (broker received dst=client ephemeral port instead of proxy listen port 45003).
