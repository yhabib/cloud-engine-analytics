import Health "Health";

persistent actor Analytics {
  public query func health() : async Text {
    Health.status();
  };
};
