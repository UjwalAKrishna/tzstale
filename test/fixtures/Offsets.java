import java.time.Instant;
import java.time.ZoneId;

/** Prints "zone epochSecond offsetSeconds" for every zone, every 60 days from 1970 to 2060. */
public class Offsets {
    public static void main(String[] args) {
        StringBuilder out = new StringBuilder();
        for (String zone : ZoneId.getAvailableZoneIds()) {
            var rules = ZoneId.of(zone).getRules();
            for (long at = 0; at < 2_840_140_800L; at += 60 * 86_400L + 3_607) {
                int offset = rules.getOffset(Instant.ofEpochSecond(at)).getTotalSeconds();
                out.append(zone).append(' ').append(at).append(' ').append(offset).append('\n');
            }
        }
        System.out.print(out);
    }
}
