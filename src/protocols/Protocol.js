// src/protocols/Protocol.js
// Base abstract protocol class. Subclasses must implement all async methods.

export default class Protocol {
  constructor(name = 'Protocol') {
    if (new.target === Protocol) {
      throw new Error('Protocol is an abstract class and cannot be instantiated directly');
    }
    this.name = name;
  }

  // Initialize and/or configure a connection to the external system
  // config: object with connection options
  async initConnection(_config) {
    throw new Error(`${this.constructor.name}.initConnection(config) must be implemented by subclass`);
  }

  // Publish a value for a given point configuration
  // pointConfig: object that identifies a point (e.g., contains pointOrd)
  // value: any serializable payload
  async publish(_pointConfig, _value) {
    throw new Error(`${this.constructor.name}.publish(pointConfig, value) must be implemented by subclass`);
  }

  // Subscribe to a point by its identifier
  // pointId: string or object identifying the point/topic
  // callback: function invoked with incoming value or message
  async subscribe(_pointId, _callback) {
    throw new Error(`${this.constructor.name}.subscribe(pointId, callback) must be implemented by subclass`);
  }

  // Disconnect and cleanup resources
  async disconnect() {
    throw new Error(`${this.constructor.name}.disconnect() must be implemented by subclass`);
  }
}
