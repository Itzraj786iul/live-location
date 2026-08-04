module.exports = {
    port: Number(process.env.PORT) || 6589,
    username: process.env.ADMIN_USERNAME || "admin",
    password: process.env.ADMIN_PASSWORD || "admin",
    token: process.env.AUTH_TOKEN || "ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb",
    isProduction: process.env.NODE_ENV === "production",
    trackingPath: process.env.TRACKING_PATH || "/today"
}
