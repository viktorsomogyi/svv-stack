# HV-32: check every line for the PEM header when loading a private key

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. You're the only one running Maven on pulsar-common right now.

Bug (HV-32): pulsar-common/src/main/java/org/apache/pulsar/common/util/SecurityUtility.java ~495-498, private key PEM loading (loadPrivateKeyFromPemStream / loadPrivateKeyFromPemFile):
  while ((currentLine = reader.readLine()) != null && !currentLine.startsWith("-----BEGIN")) { reader.readLine(); }
The extra reader.readLine() in the loop body discards a line, so only odd-positioned lines are checked. With an odd number of lines before "-----BEGIN PRIVATE KEY-----" (e.g. one "Bag Attributes" line, or openssl pkcs12 -nodes output with 3 attribute lines), the BEGIN line is swallowed and loading fails with KeyManagementException("Private key loading error"). The comment above says "Jump to the first line after -----BEGIN". A verifier reproduced it.

Tasks:
1. Add a NEW test class next to the existing SecurityUtility tests (find them under pulsar-common/src/test/java/org/apache/pulsar/common/util/, e.g. SecurityUtilityTest; if there is none, put it in that package), e.g. SecurityUtilityPemLeadingLinesTest. Use an existing PKCS8 private key resource from the repo's test resources (grep for "BEGIN PRIVATE KEY" under pulsar-common/src/test/resources or other modules' test resources that pulsar-common tests can access). Build in-memory variants with 0, 1, 2 and 3 leading lines (e.g. "Bag Attributes", "    localKeyID: 01", "Key Attributes: <No Attributes>") and assert that SecurityUtility.loadPrivateKeyFromPemStream (or the public method that exists) loads the same key for all variants. Confirm it fails on the current code (1 and 3 leading lines). Add the ASF header and no explanatory comments.
2. Minimal fix: remove the extra reader.readLine() from the loop body (leave the loop body empty, or restructure minimally) so every line is checked. Keep the existing comment accurate. Nothing else.
3. Run: mvn -o -q test -pl pulsar-common -Dtest='SecurityUtility*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-common -Dpulsar.basedir=/pulsar (checkstyle may forbid empty blocks; if so, restructure, e.g. a do/while or a loop with a single readLine in the condition plus a `continue`-free form that passes checkstyle).
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
