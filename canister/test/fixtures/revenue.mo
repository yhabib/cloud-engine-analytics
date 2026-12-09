// Shared contract for tracker revenue serialization and canister revenue parsing.
module {
  public type Example = { title : Text; event : Text; value : Text; amount : Text; currency : Text; body : Text; parsedAmount : Text; parsedCurrency : Text };

  public let examples : [Example] = [
    {
      title = "number amount";
      event = "checkout";
      value = "";
      amount = "n:19.99";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=19.990&q=USD";
      parsedAmount = "19990";
      parsedCurrency = "USD";
    },
    {
      title = "text amount and lower-case currency";
      event = "checkout";
      value = "";
      amount = "s:19.99";
      currency = "eur";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=19.99&q=eur";
      parsedAmount = "19990";
      parsedCurrency = "EUR";
    },
    {
      title = "with a value";
      event = "checkout";
      value = "pro";
      amount = "n:5";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&v=pro&a=5.000&q=USD";
      parsedAmount = "5000";
      parsedCurrency = "USD";
    },
    {
      title = "zero amount";
      event = "checkout";
      value = "";
      amount = "s:0";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=0&q=USD";
      parsedAmount = "0";
      parsedCurrency = "USD";
    },
    {
      title = "three decimals";
      event = "checkout";
      value = "";
      amount = "s:0.125";
      currency = "JPY";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=0.125&q=JPY";
      parsedAmount = "125";
      parsedCurrency = "JPY";
    },
    {
      title = "largest amount";
      event = "checkout";
      value = "";
      amount = "s:1000000000";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1000000000&q=USD";
      parsedAmount = "1000000000000";
      parsedCurrency = "USD";
    },
    {
      title = "too large";
      event = "checkout";
      value = "";
      amount = "s:1000000000.001";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1000000000.001&q=USD";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "negative number";
      event = "checkout";
      value = "";
      amount = "n:-5";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=-5.000&q=USD";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "four decimals";
      event = "checkout";
      value = "";
      amount = "s:1.2345";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1.2345&q=USD";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "exponent text";
      event = "checkout";
      value = "";
      amount = "s:1e3";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1e3&q=USD";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "comma decimal";
      event = "checkout";
      value = "";
      amount = "s:1,50";
      currency = "USD";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=1%2C50&q=USD";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "two-letter currency";
      event = "checkout";
      value = "";
      amount = "s:10";
      currency = "US";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=10&q=US";
      parsedAmount = "";
      parsedCurrency = "";
    },
    {
      title = "currency with a digit";
      event = "checkout";
      value = "";
      amount = "s:10";
      currency = "US1";
      body = "n=checkout&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&a=10&q=US1";
      parsedAmount = "";
      parsedCurrency = "";
    },
  ];
}
