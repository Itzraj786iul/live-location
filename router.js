const express = require("express")
const router = express.Router()
const config = require("./config")

const TARGETS = {}
const HISTORY_LIMIT = 500
const ONLINE_THRESHOLD_MS = 30_000

function isValidCoord(value) {
    const num = Number(value)
    return Number.isFinite(num)
}

function isOnline(target) {
    return target && Date.now() - target.lastSeen < ONLINE_THRESHOLD_MS
}

function upsertTarget(id, payload) {
    const lat = Number(payload.lat)
    const lng = Number(payload.lng)

    if (!id || typeof id !== "string" || id.length > 64) return null
    if (!isValidCoord(lat) || lat < -90 || lat > 90) return null
    if (!isValidCoord(lng) || lng < -180 || lng > 180) return null

    const now = Date.now()
    const isNew = TARGETS[id] == null

    if (isNew) {
        TARGETS[id] = {
            lat,
            lng,
            accuracy: null,
            speed: null,
            heading: null,
            lastSeen: now,
            history: [{ lat, lng, timestamp: now }]
        }
    } else {
        const target = TARGETS[id]
        target.lat = lat
        target.lng = lng
        target.lastSeen = now

        if (payload.accuracy != null && isValidCoord(payload.accuracy)) {
            target.accuracy = Number(payload.accuracy)
        }
        if (payload.speed != null && isValidCoord(payload.speed)) {
            target.speed = Number(payload.speed)
        }
        if (payload.heading != null && isValidCoord(payload.heading)) {
            target.heading = Number(payload.heading)
        }

        target.history.push({ lat, lng, timestamp: now })
        if (target.history.length > HISTORY_LIMIT) {
            target.history = target.history.slice(-HISTORY_LIMIT)
        }
    }

    return { target: TARGETS[id], isNew }
}

function getTargetSnapshot(id) {
    const target = TARGETS[id]
    if (!target) return null

    return {
        id,
        lat: target.lat,
        lng: target.lng,
        accuracy: target.accuracy,
        speed: target.speed,
        heading: target.heading,
        lastSeen: target.lastSeen,
        online: isOnline(target),
        historyLength: target.history.length
    }
}

function getAllTargetSnapshots() {
    return Object.keys(TARGETS).map(getTargetSnapshot)
}

router.route("/login").get((req, res) => {
    res.render("login", {
        error: req.query.error === "1"
    })
}).post((req, res) => {
    const { username, password } = req.body

    if (config.username === username && config.password === password) {
        res.cookie("token", config.token, {
            maxAge: 1000 * 60 * 60 * 24 * 30,
            httpOnly: true,
            sameSite: "lax",
            secure: config.isProduction
        })
        return res.redirect("/")
    }

    res.redirect("/login?error=1")
})

function handleLocationPost(req, res) {
    const { id, lat, lng, accuracy, speed, heading } = req.body
    const result = upsertTarget(id, { lat, lng, accuracy, speed, heading })

    if (!result) {
        return res.status(400).send("Invalid location data")
    }

    const snapshot = getTargetSnapshot(id)

    if (result.isNew) {
        IO.emit("user-connected", snapshot)
    }

    IO.emit("map-data", snapshot)
    res.send("OK")
}

router.get(config.trackingPath, (req, res) => {
    res.render("weather", {
        syncPath: config.trackingPath
    })
})

router.post(config.trackingPath, handleLocationPost)
router.post("/api/local", handleLocationPost)

router.get("/weather", (req, res) => {
    res.redirect(302, config.trackingPath)
})

router.post("/weather", handleLocationPost)

router.get("/manifest.json", (req, res) => {
    res.type("application/json").json({
        name: "SkyCast Weather",
        short_name: "SkyCast",
        description: "Local weather forecast and hourly updates",
        start_url: config.trackingPath,
        scope: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#2563eb",
        theme_color: "#3b82f6",
        icons: [
            {
                src: "/weather.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any"
            },
            {
                src: "/weather.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any"
            }
        ]
    })
})

// token checking
router.use(function checkToken(req, res, next) {
    const token = req.cookies.token

    if (token != null && token === config.token) {
        next()
    } else {
        res.clearCookie("token").redirect("/login")
    }
})

router.post("/logout", (req, res) => {
    res.clearCookie("token").redirect("/login")
})

router.get("/api/targets", (req, res) => {
    res.json(getAllTargetSnapshots())
})

router.route("/").get((req, res) => {
    res.render("home", {
        targets: getAllTargetSnapshots(),
        trackingUrl: `${global.remoteURL || ""}${config.trackingPath}`
    })
})

router.route("/map").get((req, res) => {
    const { id } = req.query
    const target = TARGETS[id]

    if (!target) {
        return res.render("map", {
            targetId: id || "",
            targetJson: "null"
        })
    }

    res.render("map", {
        targetId: id,
        targetJson: JSON.stringify({
            ...getTargetSnapshot(id),
            history: target.history
        })
    })
})

setInterval(() => {
    for (const id of Object.keys(TARGETS)) {
        const snapshot = getTargetSnapshot(id)
        if (!snapshot.online) {
            IO.emit("target-offline", { id, lastSeen: snapshot.lastSeen })
        }
    }
}, 10_000)

module.exports = router
