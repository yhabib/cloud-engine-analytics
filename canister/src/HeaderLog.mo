import Array "mo:core/Array";

module {
  /// (name, value), stored exactly as received.
  public type Header = (Text, Text);
  /// The headers of one call, in received order.
  public type Entry = [Header];

  public let capacity : Nat = 20;

  /// Returns a new log, newest first: `entry` followed by the first
  /// (capacity - 1) items of `log`.
  public func add(log : [Entry], entry : Entry) : [Entry] {
    let keep : Nat = if (log.size() < capacity - 1) log.size() else capacity - 1;
    Array.tabulate<Entry>(keep + 1, func(i) = if (i == 0) entry else log[i - 1]);
  };
}
