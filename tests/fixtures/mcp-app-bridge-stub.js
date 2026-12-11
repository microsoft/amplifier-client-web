export class AppBridge{
 constructor(...args){this.args=args;this.contexts=[];this.listeners={};globalThis.mcpTestBridges.push(this)}
 async connect(transport){this.transport=transport;await this.listeners.sandboxready?.();await this.oninitialized?.()}
 addEventListener(name,listener){this.listeners[name]=listener}
 setRequestHandler(name,handler){if(name==='tools/list')this.onlisttools=handler}
 async sendSandboxResourceReady(value){this.resource=value}
 setHostContext(value){this.contexts.push(value)}
 async close(){this.closed=true}
 async teardownResource(){this.teardowns=(this.teardowns||0)+1}
 async sendToolListChanged(){this.toolListChanges=(this.toolListChanges||0)+1}
 async sendResourceListChanged(){this.resourceListChanges=(this.resourceListChanges||0)+1}
 async sendToolInput(){}
 async sendToolResult(){}
}
export class PostMessageTransport{}
// Lifecycle tests stub the bridge, not the transport's schema security tests.
export const McpUiInitializeRequestSchema={safeParse:value=>({success:true,data:value})};
export const McpUiInitializedNotificationSchema=McpUiInitializeRequestSchema;
