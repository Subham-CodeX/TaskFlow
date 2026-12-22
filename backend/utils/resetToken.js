const crypto = require("crypto");

const generateResetToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

const hashResetToken = (token) => {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
};

const getResetTokenExpiry = () => {
  // 10 minutes
  return new Date(
    Date.now() + 10 * 60 * 1000
  );
};

module.exports = {
  generateResetToken,
  hashResetToken,
  getResetTokenExpiry,
};