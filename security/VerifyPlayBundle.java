import java.io.OutputStream;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.jar.JarFile;

class VerifyPlayBundle {
    public static void main(String[] args) throws Exception {
        if (args.length < 1 || args.length > 2) throw new IllegalArgumentException("Provide the AAB and expected signer fingerprint.");
        // Without a known fingerprint every entry must still be signed, all by the same certificate.
        String expected = args.length < 2 ? "" : args[1].replace(":", "").trim().toLowerCase(Locale.ROOT);
        if (!expected.isEmpty() && !expected.matches("[0-9a-f]{64}")) throw new IllegalArgumentException("Set PLAY_UPLOAD_CERT_SHA256 to the Play upload certificate fingerprint.");
        var digest = MessageDigest.getInstance("SHA-256");
        int payloadEntries = 0;
        try (var bundle = new JarFile(Path.of(args[0]).toFile(), true)) {
            for (var entries = bundle.entries(); entries.hasMoreElements();) {
                var entry = entries.nextElement();
                if (entry.isDirectory() || entry.getName().startsWith("META-INF/")) continue;
                try (var payload = bundle.getInputStream(entry)) {
                    payload.transferTo(OutputStream.nullOutputStream());
                }
                var signers = entry.getCodeSigners();
                if (signers == null || signers.length != 1) throw new SecurityException("Missing or unexpected signer count for " + entry.getName());
                var leaf = signers[0].getSignerCertPath().getCertificates().get(0);
                String actual = HexFormat.of().formatHex(digest.digest(leaf.getEncoded()));
                if (expected.isEmpty()) expected = actual;
                if (!expected.equals(actual)) throw new SecurityException("Unexpected upload certificate for " + entry.getName());
                payloadEntries++;
            }
        }
        if (payloadEntries == 0) throw new SecurityException("No signed Android bundle payload.");
        System.out.println("Verified the Play upload certificate " + expected + " on " + payloadEntries + " bundle entries.");
    }
}
