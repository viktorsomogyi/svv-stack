# HV-12: reject unknown min_available failover policy params

## Bug description the run worked from

ID HV-12. Decide on your own: no user is present (headless run). Bug: pulsar-client-tools/src/main/java/org/apache/pulsar/admin/cli/CmdNamespaceIsolationPolicy.java:226-243 createNamespaceIsolationData: for --auto-failover-policy-type min_available, the key-validation loop over expectParamKeys {"min_limit","usage_threshold"} uses `break` (only exits the inner loop) and then unconditionally sets `error = false` whenever the map has 2 entries, so wrong keys (a=1,b=2) are accepted instead of rejected with ParameterException "Unknown auto failover policy params specified". Also line 192 message "unable to parse primary parameter list: " + namespaces prints the namespaces list instead of primary. 
