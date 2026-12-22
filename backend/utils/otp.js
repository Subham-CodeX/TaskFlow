const crypto = require("crypto");

const generateOTP = () => {
  return crypto
    .randomInt(100000, 1000000)
    .toString();
};

const getOTPExpiry = () => {
  return new Date(
    Date.now() + 10 * 60 * 1000
  );
};

const hashOTP = (otp) => {
  return crypto
    .createHash("sha256")
    .update(otp)
    .digest("hex");
};

const compareOTP = (
  otp,
  hashedOTP
) => {
  const hashed =
    hashOTP(otp);

  return hashed === hashedOTP;
};

module.exports = {
  generateOTP,
  getOTPExpiry,
  hashOTP,
  compareOTP,
};