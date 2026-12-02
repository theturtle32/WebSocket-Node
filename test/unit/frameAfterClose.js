var test = require('tape');
var Duplex = require('stream').Duplex;

var WebSocketClient = require('../../lib/WebSocketClient');
var WebSocketConnection = require('../../lib/WebSocketConnection');

var closeFrame = Buffer.from([0x88, 0x02, 0x03, 0xe8]); // close 1000
var lateFrames = {
  ping: Buffer.from([0x89, 0x00]),
  text: Buffer.from([0x81, 0x01, 0x61]),
  close: Buffer.from([0x88, 0x02, 0x03, 0xe8])
};

// Give a client connection the server's close frame and then one more frame,
// as two 'data' events in the same tick (a TLS socket does this when one TCP
// read holds two TLS records).
function closeThenFrame(frame, callback) {
  var events = [];
  var socket = new Duplex({
    read: function() {},
    write: function(chunk, encoding, cb) { cb(); }
  });
  socket.setNoDelay = socket.setTimeout = socket.setKeepAlive = function() {};
  socket.on('error', function() {});

  var connection = new WebSocketConnection(socket, [], null, true, new WebSocketClient().config);
  connection._addSocketEventListeners();
  connection.on('message', function(message) {
    events.push('message');
    connection.sendUTF(message.utf8Data);
  });
  connection.on('ping', function() { events.push('ping'); });
  connection.on('error', function(error) { events.push('error ' + (error.code || error.message)); });
  connection.on('close', function(code) {
    setTimeout(function() {
      callback({ code: code, events: events });
    }, 20);
  });

  socket.push(closeFrame);
  socket.push(frame);
  setTimeout(function() { socket.push(null); }, 10);
}

Object.keys(lateFrames).forEach(function(name) {
  test('A ' + name + ' frame in the same tick as the server\'s close frame is ignored', function(t) {
    closeThenFrame(lateFrames[name], function(result) {
      t.equal(result.code, 1000, 'the connection closes cleanly with 1000');
      // A reply after socket.end() gives the event error ERR_STREAM_WRITE_AFTER_END.
      t.deepEqual(result.events, [], 'no event runs after the close frame');
      t.end();
    });
  });
});
