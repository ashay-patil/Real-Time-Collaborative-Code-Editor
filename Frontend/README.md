# SocketIOProvider and YSocketIO
---

## 1. First, understand the goal

We want to recreate a very simple version of your system:

* One user types something
* That data goes to the server
* The server sends it to all other users
* Other users receive it and update their UI

We will not worry about conflict handling or merging. Only message flow.

---

## 2. Server code (manual version)

Imagine your server is written like this:

```js
import express from "express"
import { createServer } from "http"
import { Server } from "socket.io"

const app = express()
const httpServer = createServer(app)

const io = new Server(httpServer, {
  cors: {
    origin: "*"
  }
})

io.on("connection", (socket) => {
  console.log("A user connected:", socket.id)

  socket.on("join-room", (roomName) => {
    socket.join(roomName)
    console.log(socket.id + " joined " + roomName)
  })

  socket.on("send-changes", (data) => {
    console.log("Received from", socket.id, ":", data)

    socket.to(data.room).emit("receive-changes", data.content)
  })

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id)
  })
})

httpServer.listen(3000, () => {
  console.log("Server running on port 3000")
})
```

---

## 3. Understanding this server step by step

When a browser connects:

```js
io.on("connection", (socket) => { ... })
```

A unique `socket` is created for that user.

You can think of `socket` as:

* A private communication channel between server and that user

---

### Joining a room

```js
socket.on("join-room", (roomName) => {
  socket.join(roomName)
})
```

When client sends `"join-room"`:

* Server puts that user into a group

If both users join `"monaco"`:

* They are now in the same room

---

### Sending data

```js
socket.on("send-changes", (data) => {
```

This runs when a client sends data.

Example data:

```js
{
  room: "monaco",
  content: "a"
}
```

---

### Broadcasting

```js
socket.to(data.room).emit("receive-changes", data.content)
```

This is the most important line.

It means:

* Take this message
* Send it to everyone in `"monaco"`
* But NOT to the sender

---

## 4. Client code (manual version)

Now imagine a very simple frontend:

```js
import { io } from "socket.io-client"

const socket = io("http://localhost:3000")

const room = "monaco"

socket.emit("join-room", room)

function sendChange(value) {
  socket.emit("send-changes", {
    room: room,
    content: value
  })
}

socket.on("receive-changes", (content) => {
  console.log("Received:", content)

  // Here you would update editor UI
})
```

---

## 5. Now let us trace one complete flow

### Step 1 — User A types

User A types:

```text
a
```

Now this function runs:

```js
sendChange("a")
```

---

### Step 2 — Client sends message

```js
socket.emit("send-changes", {
  room: "monaco",
  content: "a"
})
```

This sends data to server.

---

### Step 3 — Server receives

```js
socket.on("send-changes", ...)
```

Server now has:

```js
{ room: "monaco", content: "a" }
```

---

### Step 4 — Server broadcasts

```js
socket.to("monaco").emit("receive-changes", "a")
```

Now all other users in `"monaco"` get this.

---

### Step 5 — User B receives

```js
socket.on("receive-changes", (content) => {...})
```

This runs in User B’s browser.

Now:

```js
content = "a"
```

---

### Step 6 — UI updates

User B updates editor:

```js
editor.setValue(content)
```

Now User B sees:

```text
a
```

---

## 6. Important observations

Now you should clearly see:

* `emit` is used to send data
* `on` is used to listen for data
* Server acts like a middleman
* Rooms ensure only relevant users get messages

---

## 7. Connecting this with your original code

Now let us map this manual system to your actual code.

### Your manual version:

```text
socket.emit("send-changes")
socket.on("receive-changes")
```

---

### Your actual code with Yjs:

You do NOT see these because:

* `SocketIOProvider` automatically does `emit`
* `YSocketIO` automatically does `on`

So internally, your system is doing exactly the same thing:

```text
emit update → server receives → server broadcasts → others receive
```

---

## 8. One key difference (very important)

In our manual example:

* We sent full text `"a"`

In your real app:

* Yjs sends **binary updates**
* These updates contain precise operations

This makes your system:

* More efficient
* Conflict-free
* Real-time scalable

---

## 9. Final mental model

You must now imagine the system like this:

* Each user has a socket
* All sockets are connected to server
* Server groups sockets into rooms
* Messages flow like:

```text
User → emit → Server → broadcast → Other users → on → UI update
```

---
---
---

---
---

# provider.awareness

---

## 1. First, what problem does “awareness” solve?

Till now, we understood how **text data** flows.

But in real collaborative editors, we also see things like:

* List of online users
* User names
* Cursor positions
* Selections (highlighted text)

Now observe carefully:
These are **not part of the document text**.

If you type `"a"`, that should be saved in the document.
But your **cursor position** or **username** should NOT become part of the document.

So we need a **separate system** to share temporary user-related data.

That system is called **Awareness**.

---

## 2. Basic idea of awareness

You can think of awareness as:

> A small shared “status object” for each user, which is visible to others but not stored permanently.

Each user has their own small object like:

```js
{
  username: "Ashay",
  cursor: { line: 3, column: 10 }
}
```

This is:

* Temporary
* Changes frequently
* Not saved in the document

---

## 3. Where does `provider.awareness` come from?

When you create:

```js
const provider = new SocketIOProvider(...)
```

Internally, this provider creates:

```js
provider.awareness
```

This is an **Awareness instance** provided by Yjs.

It is responsible for:

* Storing user states
* Sending updates to others
* Receiving updates from others

---

## 4. Your code: setting user data

You wrote:

```js
provider.awareness.setLocalStateField("user", { username })
```

Let us decode this line carefully.

### (a) `setLocalStateField`

This means:

> “Set a field in my personal awareness state”

### (b) `"user"`

This is just a key (like an object property).

You could also write:

```js
"cursor"
"color"
"status"
```

### (c) `{ username }`

This is the value you are setting.

So internally, your awareness state becomes:

```js
{
  user: {
    username: "Ashay"
  }
}
```

---

## 5. What happens after setting this?

As soon as you call:

```js
provider.awareness.setLocalStateField(...)
```

four things happen internally:

---

### Step 1 — Local update

Your browser stores:

```js
{
  clientId_1: {
    user: { username: "Ashay" }
  }
}
```

---

### Step 2 — Send to server

Provider automatically sends this to server using Socket.IO.

Conceptually:

```text
socket.emit("awareness-update", yourState)
```

---

### Step 3 — Server broadcasts

Server receives and sends to others:

```text
socket.to(room).emit("awareness-update", state)
```

---

### Step 4 — Other users receive

Other clients do:

```text
socket.on("awareness-update", ...)
```

And update their awareness data.

---

## 6. How awareness is stored across users (VERY IMPORTANT)

Each user’s browser stores awareness of:

* itself ✅
* all other connected users ✅

So every client maintains a **local copy of everyone’s awareness state**.

---

## 7. How this actually works step-by-step

### 1. Each client has its own Awareness instance

When you do:

```js
const provider = new SocketIOProvider(...)
```

Internally:

```js
provider.awareness
```

is created **on every client separately**.

So:

* Your browser → has its own awareness store
* Other users → have their own awareness stores

---

### 2. You set your own state (local first)

```js
provider.awareness.setLocalStateField("user", { username: "Ashay" })
```

This ONLY updates your local memory first:

```js
{
  clientId_1: {
    user: { username: "Ashay" }
  }
}
```

---

### 3. Provider syncs this automatically

Now the important part:

The provider automatically sends this state to others via WebSocket (Socket.IO).

You do NOT write:

```js
socket.emit(...)
```

Yjs handles this internally.

---

### 4. Other clients receive it

Other users’ browsers receive this update.

Now THEIR awareness store becomes:

```js
{
  clientId_1: { user: { username: "Ashay" } },   // YOU
  clientId_2: { user: { username: "Rahul" } }    // THEMSELVES
}
```

👉 **Key Idea:**

> Every client maintains a Map of all clients’ states.

---

## 8. Internal structure of awareness (mental model)

Each client stores something like:

```js
Map {
  clientId_1 → state of user 1
  clientId_2 → state of user 2
  clientId_3 → state of user 3
}
```

---

## 9. Getting all users’ awareness data

You wrote:

```js
const states = Array.from(provider.awareness.getStates().values())
```

### What is `getStates()`?

This returns a **Map of all users’ awareness states**.

Conceptually:

```js
{
  client1: { user: { username: "A" } },
  client2: { user: { username: "B" } }
}
```

---

### Important clarification

When you call:

```js
provider.awareness.getStates()
```

👉 You are **NOT asking the server**.

👉 You are just reading your **local cache of all users’ awareness data**.

---

### Why `.values()`?

Because we only need the values (not IDs).

---

### Why `Array.from()`?

Because Map is not a normal array.

So we convert it to:

```js
[
  { user: { username: "A" } },
  { user: { username: "B" } }
]
```

---

## 10. Filtering valid users

```js id="o98ovm"
states.filter(state => state.user && state.user.username)
```

This removes invalid entries.

---

## 11. Extracting usernames

```js id="o0l5c7"
.map(state => state.user)
```

Final result:

```js
[
  { username: "A" },
  { username: "B" }
]
```

---

## 12. Listening for awareness changes

```js id="n0q41f"
provider.awareness.on("change", () => {
```

This is like:

```js
socket.on("awareness-update")
```

Whenever:

* A user joins
* A user leaves
* A user updates their state

This event runs.

---

## 13. Handling user leaving

You wrote:

```js id="q1a6k6"
function handleBeforeUnload() {
  provider.awareness.setLocalStateField("user", null)
}
```

This means:

> “I am leaving, remove my user data”

So others will remove you from their list.

---

## 14. Very important difference from Yjs document

Now understand the key distinction:

### Yjs Document (`ydoc`)

* Stores actual content
* Persistent
* Conflict-free merging

### Awareness

* Stores temporary user info
* Not saved
* Automatically removed when user disconnects

---

## 15. Manual Socket.IO version (to match your understanding)

Let us rewrite awareness without Yjs.

### Client:

```js
socket.emit("user-joined", { username: "Ashay" })

socket.on("users-update", (users) => {
  console.log(users)
})
```

---

### Server:

```js
let users = {}

io.on("connection", (socket) => {
  socket.on("user-joined", (data) => {
    users[socket.id] = data

    io.emit("users-update", Object.values(users))
  })

  socket.on("disconnect", () => {
    delete users[socket.id]

    io.emit("users-update", Object.values(users))
  })
})
```

---

### Compare with your code

Your code is doing the same thing, but automatically:

* `setLocalStateField` → emit user data
* `awareness.on("change")` → listen for updates
* `getStates()` → get all users

---

## 16. Real-world analogy

Think of awareness like a classroom attendance board:

* Each student writes their name on a board
* When someone enters → name appears
* When someone leaves → name is erased

But this board:

* Is NOT stored permanently
* Exists only while class is running

---

## 17. Final understanding

You should now clearly see:

* Awareness is a **real-time shared user state system**
* It uses the same Socket.IO pipeline as Yjs updates
* But it is used for **user presence, not document content**

---