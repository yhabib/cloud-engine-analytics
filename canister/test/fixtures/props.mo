// Shared contract for tracker beacon serialization and canister property parsing.
module {
  public type Example = { title : Text; event : Text; value : Text; props : Text; body : Text; parsed : Text };

  public let examples : [Example] = [
    {
      title = "string property";
      event = "signup";
      value = "";
      props = "plan:s:pro";
      body = "n=signup&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.plan=pro";
      parsed = "plan=pro";
    },
    {
      title = "number property";
      event = "purchase";
      value = "";
      props = "amount:n:3.5";
      body = "n=purchase&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.amount=3.5";
      parsed = "amount=3.5";
    },
    {
      title = "false boolean property";
      event = "signup";
      value = "";
      props = "trial:b:false";
      body = "n=signup&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.trial=false";
      parsed = "trial=false";
    },
    {
      title = "event value and properties";
      event = "wallet_connect";
      value = "plug";
      props = "network:s:mainnet|retry:b:false";
      body = "n=wallet_connect&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&v=plug&k.network=mainnet&k.retry=false";
      parsed = "network=mainnet|retry=false";
    },
    {
      title = "object form with only an event value sent";
      event = "wallet_connect";
      value = "plug";
      props = "attempt:n:NaN";
      body = "n=wallet_connect&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&v=plug";
      parsed = "";
    },
    {
      title = "property value with a space";
      event = "filter";
      value = "";
      props = "city:s:New York";
      body = "n=filter&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.city=New+York";
      parsed = "city=New York";
    },
    {
      title = "invalid property names sent and dropped";
      event = "signup";
      value = "";
      props = "bad-name:s:hyphen|abcdefghijklmnopqrstuvwxyz1234567:s:long|plan:s:pro";
      body = "n=signup&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.bad-name=hyphen&k.abcdefghijklmnopqrstuvwxyz1234567=long&k.plan=pro";
      parsed = "plan=pro";
    },
    {
      title = "nine valid properties in body order";
      event = "filter";
      value = "";
      props = "z:n:1|y:n:2|x:n:3|w:n:4|v:n:5|u:n:6|t:n:7|s:n:8|r:n:9";
      body = "n=filter&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.z=1&k.y=2&k.x=3&k.w=4&k.v=5&k.u=6&k.t=7&k.s=8&k.r=9";
      parsed = "z=1|y=2|x=3|w=4|v=5|u=6|t=7|s=8";
    },
    {
      title = "70-character property value";
      event = "filter";
      value = "";
      props = "label:s:0123456789012345678901234567890123456789012345678901234567890123456789";
      body = "n=filter&p=%2F&r=&u=&m=&c=&f=&l=en-US&z=UTC&k.label=0123456789012345678901234567890123456789012345678901234567890123456789";
      parsed = "label=0123456789012345678901234567890123456789012345678901234567890123";
    },
  ];
};
