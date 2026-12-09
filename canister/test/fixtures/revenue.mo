// Shared contract for tracker revenue beacon keys and canister revenue parsing.
module {
  public type Example = { title : Text; event : Text; value : Text; amount : Text; currency : Text; body : Text; parsed : Text };

  public let examples : [Example] = [
    {
      title = "number amount";
      event = "purchase";
      value = "";
      amount = "n:19.99";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=19.99&q=USD";
      parsed = "19990 USD";
    },
    {
      title = "string amount and lower case currency";
      event = "purchase";
      value = "";
      amount = "s:5";
      currency = "eur";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=5&q=eur";
      parsed = "5000 EUR";
    },
    {
      title = "number rounded to 3 decimals";
      event = "purchase";
      value = "";
      amount = "n:1.23456";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1.235&q=USD";
      parsed = "1235 USD";
    },
    {
      title = "string with 4 decimals";
      event = "purchase";
      value = "";
      amount = "s:1.2345";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1.2345&q=USD";
      parsed = "";
    },
    {
      title = "negative string";
      event = "purchase";
      value = "";
      amount = "s:-5";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=-5&q=USD";
      parsed = "";
    },
    {
      title = "exactly 1 billion";
      event = "purchase";
      value = "";
      amount = "s:1000000000";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1000000000&q=USD";
      parsed = "1000000000000 USD";
    },
    {
      title = "just above 1 billion";
      event = "purchase";
      value = "";
      amount = "s:1000000000.001";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1000000000.001&q=USD";
      parsed = "";
    },
    {
      title = "currency with 2 letters";
      event = "purchase";
      value = "";
      amount = "n:5";
      currency = "US";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=5&q=US";
      parsed = "";
    },
    {
      title = "currency with 4 letters";
      event = "purchase";
      value = "";
      amount = "n:5";
      currency = "USDT";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=5&q=USDT";
      parsed = "";
    },
    {
      title = "half a unit";
      event = "purchase";
      value = "";
      amount = "n:0.5";
      currency = "chf";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=0.5&q=chf";
      parsed = "500 CHF";
    },
    {
      title = "value, revenue and props";
      event = "purchase";
      value = "pro";
      amount = "n:49";
      currency = "USD";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&v=pro&a=49&q=USD&k.seats=3";
      parsed = "49000 USD";
    },
    {
      title = "no revenue option";
      event = "purchase";
      value = "";
      amount = "";
      currency = "";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC";
      parsed = "";
    },
  ];
};
