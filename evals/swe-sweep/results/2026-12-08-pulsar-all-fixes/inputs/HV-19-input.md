# HV-19: reject NAR entries that resolve outside the extraction directory

## Bug description the run worked from

Repository /pulsar (Apache Pulsar 2.10.1, Maven, offline). Do NOT commit, branch, or edit/delete existing tests. Other agents may be reading the repo; only you run Maven on pulsar-common right now.

Bug (HV-19): pulsar-common/src/main/java/org/apache/pulsar/common/nar/NarUnpacker.java, `unpack` (~116-130), builds `File f = new File(workingDirectory, name)` from each raw JarEntry name with no check that f stays inside workingDirectory. A NAR (uploaded as a source/sink package, extracted during REST validation via FunctionCommon.extractNarClassLoader -> NarClassLoaderBuilder -> NarUnpacker) containing entries like `../../evil.txt` or `../outside/` writes or creates files outside the extraction directory (zip slip).

Tasks:
1. Add a NEW test class next to NarUnpackerTest in pulsar-common/src/test/java/org/apache/pulsar/common/nar/, e.g. NarUnpackerPathTraversalTest. Look at NarUnpackerTest to see how it builds NARs and calls unpack/unpackNar. Build a zip/jar in a temp dir containing an entry whose name traverses out of the extraction dir (e.g. "../../hv19-escaped.txt", resolving to a location inside the test's temp root so the test stays sandboxed). Call NarUnpacker.unpackNar (or the relevant entry point) and assert that it fails (IOException, or whatever propagates) AND that no file was written outside the extraction directory. Confirm it fails on the current code because the escaped file gets written. Clean up the temp files. Add the ASF header and no explanatory comments.
2. Minimal fix in NarUnpacker.unpack: compute the canonical path of workingDirectory once and, for each entry, reject (throw IOException with a clear message including the entry name) any entry whose canonical target isn't inside it (i.e. not equal to the dir and not starting with dir + File.separator). Keep everything else unchanged and match the code style. Check how doUnpackNar handles the IOException (cleanup) and keep that behavior.
3. Run: mvn -o -q test -pl pulsar-common -Dtest='NarUnpacker*' -DtestFailFast=false -Dcheckstyle.skip -Dspotbugs.skip -Dlicense.skip -Drat.skip -DfailIfNoTests=false
   and: mvn -o -q checkstyle:check -pl pulsar-common -Dpulsar.basedir=/pulsar
4. Run `git add -N` on the new file.
Report: files, the main diff, the failure before the fix, and the results after it.
