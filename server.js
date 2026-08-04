const { tunnel: cloudflaredTunnel } = require("cloudflared")
const cookieParser = require("cookie-parser")
const socketIO = require("socket.io")
const config = require("./config")
const express = require("express")
const tarkine = require("tarkine")
const http = require("http")

const app = express()
const server = http.createServer(app)
const io = new socketIO.Server(server, {
    transports: ["websocket", "polling"]
})
const PORT = process.env.PORT || config.port
const isProduction = process.env.NODE_ENV === "production"

global.remoteURL
global.IO = io

app.set("trust proxy", 1)
app.set("view engine", "html")
app.engine("html", tarkine.renderFile)
app.use(cookieParser())
app.use(express.urlencoded({ extended: false }))
app.use(express.static(__dirname + "/public"))
app.use(express.json())

app.use("/", require("./router"))

function getPublicUrl(port) {
    if (process.env.PUBLIC_URL) {
        return process.env.PUBLIC_URL.replace(/\/$/, "")
    }
    if (process.env.RENDER_EXTERNAL_URL) {
        return process.env.RENDER_EXTERNAL_URL.replace(/\/$/, "")
    }
    if (process.env.RAILWAY_PUBLIC_DOMAIN) {
        return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    }
    return `http://localhost:${port}`
}

server.listen(PORT, async () => {
    const localURL = `http://localhost:${PORT}`

    if (isProduction) {
        remoteURL = getPublicUrl(PORT)
    } else {
        try {
            remoteURL = await cloudflaredTunnel({ "--url": localURL }).url
        } catch {
            remoteURL = localURL
        }
    }

    console.log(`LOCAL  : ${localURL}`)
    console.log(`PUBLIC : ${remoteURL}`)
})
