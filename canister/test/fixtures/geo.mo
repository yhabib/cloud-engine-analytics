// Contract between scripts/geo-update.mjs (writes the GEO1 table) and canister/src/Geo.mo (reads it). Made-up data in documentation ranges, not DB-IP data.
module {
  public let csv : Text = "192.0.2.0,192.0.2.127,FR\n192.0.2.128,192.0.2.255,FR\n198.51.100.0,198.51.100.255,\n203.0.113.0,203.0.113.255,DE\n2001:db8::,2001:db8:0:ffff:ffff:ffff:ffff:ffff,JP\n2001:db8:2::,2001:db8:2:ffff:ffff:ffff:ffff:ffff,BR\n";
  public let table : Text = "47454f310000000500000005000000005a5ac00002004652c00003005a5acb0071004445cb0072005a5a00000000000000005a5a20010db8000000004a5020010db8000100005a5a20010db800020000425220010db8000300005a5a";
  public let sha256 : Text = "544ccc0da32e0d067ee40d25b70c40a32ebd5f90b624b9f53f698c25982f4a70";
  public let lookups : [(Text, ?Text)] = [
    ("0.0.0.0", null), ("192.0.1.255", null), ("192.0.2.0", ?"FR"), ("192.0.2.255", ?"FR"), ("192.0.3.0", null),
    ("198.51.100.7", null), ("203.0.113.0", ?"DE"), ("203.0.113.255", ?"DE"), ("203.0.114.0", null), ("255.255.255.255", null),
    ("::ffff:203.0.113.9", ?"DE"), ("::FFFF:cb00:7109", ?"DE"),
    ("2001:db7:ffff:ffff::", null), ("2001:db8::", ?"JP"), ("2001:db8:0:ffff:ffff:ffff:ffff:ffff", ?"JP"), ("2001:db8:1::1", null),
    ("2001:DB8:2:0:0:0:0:1", ?"BR"), ("2001:db8:2:ffff::", ?"BR"), ("2001:db8:3::", null), ("::", null), ("::1", null),
    ("", null), ("192.0.2", null), ("192.0.2.256", null), ("192.0.2.01", null), ("192.0.2.0.1", null), (" 192.0.2.1", null),
    ("2001:db8::1::2", null), ("2001:db8:0:0:0:0:0:0:1", null), ("2001:db8:::1", null), ("12345::", null), ("2001:db8::g", null),
    ("fe80::1%eth0", null), ("[2001:db8::1]", null), ("example.com", null), ("::ffff:192.0.2.256", null)
  ];
};
