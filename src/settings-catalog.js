const control=(label,keywords=[],readActions=[],writeActions=[],storage,id)=>({
 ...(id?{id}:{}),label,keywords,readActions,writeActions,...(storage?{storage}:{})
});
const section=(title,controls=[])=>({title,controls});
const page=(id,title,scope,options={})=>({
 id,title,scope,readActions:[],writeActions:[],keywords:[],sections:[],...options
});

// The host's #2393 actions; only apply changes another computer.
const remoteInstallReads=['remoteInstall.discover','remoteInstall.probe','remoteInstall.plan','remoteInstall.status'];
const remoteInstallWrites=['remoteInstall.apply'];

// Canonical navigation and search index for the bundled Settings surface.
// Values and credentials are deliberately absent; this describes controls and
// their owners, not a snapshot of anyone's configuration.
export const settingsCatalog={
 version:1,
 categories:[
  {id:'ai',title:'AI connections',pages:[
   page('ai-connections','AI connections','Across workspaces on this Amplifier',{
    readActions:['providers.list','providers.decisionModels','providers.models','routing.list'],
    writeActions:['providers.save','providers.rename','providers.remove','providers.reorder','providers.finishSetup','providers.login','providers.credentials'],
    keywords:['AI service','provider','API key','account','default model','rename connection'],
    sections:[section('AI connections',[
     control('Preferred chat connection',['AI service','default AI'],['providers.list'],['providers.reorder']),
     control('Connect AI',['connect account','sign in','API key'],['providers.list'],['providers.save','providers.login','providers.credentials']),
     control('Rename connection',['connection name','custom label','display name'],['providers.list'],['providers.rename']),
     control('Choose a model',['model selection','available models'],['providers.list','providers.models'],['providers.finishSetup']),
    ])],
   }),
   page('overview','AI connections','Across workspaces on this Amplifier',{
    keywords:['AI service','provider','API key','account','default model'],
   }),
  ]},
  {id:'general',title:'General',pages:[
   page('chat-input','Chat & input','Each option names whether it affects this browser or this Amplifier',{
    readActions:['providers.chatHelpers','providers.list','providers.models'],
    writeActions:['providers.configureChatHelpers'],
    keywords:['chat helpers','keyboard','Enter','Return','automatic chat names','suggested messages','scroll','auto-scroll','reading'],
    sections:[
     section('Chat helpers',[
      control('Automatic chat names',['auto name','chat title'],['providers.chatHelpers'],['providers.configureChatHelpers']),
      control('Allow continuous renaming',['rename chat titles'],['providers.chatHelpers'],['providers.configureChatHelpers']),
      control('Suggested next messages',['suggestions','follow-up prompts'],['providers.chatHelpers'],['providers.configureChatHelpers']),
      control('Helper model',['connection','model choice'],['providers.chatHelpers','providers.list','providers.models'],['providers.configureChatHelpers']),
      control('Reasoning effort',['helper reasoning','effort'],['providers.chatHelpers'],['providers.configureChatHelpers']),
      control('Custom suggestion instruction',['custom instruction','suggestion prompt'],['providers.chatHelpers'],['providers.configureChatHelpers']),
     ]),
     section('Writing',[
      control('Enter / Return key',['Enter key','Return key','send on Enter','new line'],[],[],'This browser'),
     ]),
     section('Reading & scrolling',[
      control('When sending a message',['scroll','auto-scroll','follow live output','stay at start of reply','pinned anchor','reading'],[],[],'This browser'),
     ]),
    ],
   }),
   page('workspaces','Workspaces','New workspace defaults on this host; sidebar placement in this browser',{
    readActions:['locations.list'],
    writeActions:['settings.update','view.update'],
    keywords:['workspace folder','folder paths','pinned workspace placement'],
    sections:[
     section('Workspace folder',[
      control('Default workspace folder',['where new workspaces live','workspace location'],[],['settings.update']),
      control('Show folder paths in the sidebar',['folder paths','path display'],[],['settings.update']),
     ]),
     section('Workspace sidebar',[
      control('Pinned workspaces',['In Pinned section','At the top of Workspaces','sidebar pin location'],['view.update'],['view.update'],'This browser'),
     ]),
    ],
   }),
   page('workspace-starters','Workspace starters','Starting choices for new workspaces on this host',{
    parent:'workspaces',readActions:['workspace.starters.list'],
    writeActions:['workspace.starters.save','workspace.starters.duplicate','workspace.starters.remove'],
    keywords:['starting setups','workspace templates','starter repositories'],
    sections:[section('Starting setups',[
     control('Manage starters',['workspace templates','starter setup'],['workspace.starters.list'],['workspace.starters.save','workspace.starters.duplicate','workspace.starters.remove']),
     control('Starter name',['template name'],['workspace.starters.list'],['workspace.starters.save']),
     control('Agent instructions',['workspace guidance'],['workspace.starters.list'],['workspace.starters.save']),
    ])],
   }),
   page('instance-branding','App name & icon','Everyone using this server and port',{
    readActions:['instanceBranding.get'],writeActions:['instanceBranding.update','instanceBranding.reset'],
    keywords:['branding','application name','icon color'],
    sections:[section('App identity',[
     control('App name',['display name'],['instanceBranding.get'],['instanceBranding.update']),
     control('Icon color',['app icon'],['instanceBranding.get'],['instanceBranding.update']),
    ])],
   }),
   page('voice','Voice','Voice settings and future voice calls on this Amplifier',{
    readActions:['voice.configuration'],
    writeActions:['settings.update','voice.configure'],
    keywords:['dictation','microphone','speech','voice model','voice replies','silent','spoken'],
    sections:[
     section('Dictation',[
      control('Dictation',['microphone in the message box','speech to text'],[],[],'This browser'),
      control('Microphone in the message box',['Automatic','Show','Hide'],[],[],'This browser'),
     ]),
     section('Voice calls',[
      control('Voice model',['speaking voice','voice preview'],['voice.configuration'],['voice.configure']),
      control('Microphone mode',['Open mic','Push-to-talk','hold to talk'],['voice.configuration'],['voice.configure']),
      control('Voice replies',['Spoken','Silent','talk back','mute speaker','on-screen text'],['voice.configuration'],['voice.configure']),
     ]),
    ],
   }),
   page('automation','Terminal & automation','This Amplifier',{
    parent:'advanced',keywords:['terminal commands','CLI','scheduled automation','schedules'],
    sections:[section('Terminal & automation',[
     control('Terminal commands',['command line','CLI flags']),
     control('Scheduled automations',['scheduled tasks','automation']),
    ])],
   }),
   page('install-app','Install app','This browser and device',{
    parent:'advanced',keywords:['install Amplifier','browser app','desktop app'],
    sections:[section('Install app',[control('Install Amplifier',['install app','browser install'])])],
   }),
  ]},
  {id:'connected-apps',title:'Connected apps',pages:[
   page('smart-tools','Smart Tools','Smart Tools installed or connected on this Amplifier',{
    readActions:['smartTools.catalog'],
    writeActions:['smartTools.installBatch','smartTools.configure','smartTools.connect','smartTools.disconnect','smartTools.install','smartTools.uninstall'],
    keywords:['tools','MCP','connected tools','tool catalog'],
    sections:[section('Smart Tools',[
     control('Installed Smart Tools',['installed tools','tool catalog'],[],['smartTools.installBatch','smartTools.uninstall']),
     control('MCP connections',['connected services','MCP servers'],[],['smartTools.configure','smartTools.connect','smartTools.disconnect']),
     control('Add from GitHub URL',['install from Git','repository URL'],['smartTools.inspect'],['smartTools.install']),
    ])],
   }),
   page('testing','Environments','Across workspaces on this Amplifier installation',{
    parent:'advanced',readActions:['testing.capacity.read','testing.sandbox.read','testing.machine.read'],
    writeActions:['testing.capacity.save','testing.sandbox.setup','testing.sandbox.check','testing.sandbox.select','testing.machine.save'],
    keywords:['Sandbox','isolated work','testing','test resources','starting image','CPU','memory'],
    sections:[section('Development environments',[
     control('Sandbox',['test runner','starting image'],['testing.sandbox.read'],['testing.sandbox.setup','testing.sandbox.check','testing.sandbox.select']),
     control('Test execution limits',['CPU','memory','queue','runner resources'],['testing.capacity.read','testing.machine.read'],['testing.capacity.save','testing.machine.save']),
    ])],
   }),
   page('external-agents','External agents','External agent connections on this Amplifier',{
    parent:'advanced',readActions:['externalAgents.list','externalAgents.get','externalAgents.discoverInstance'],
    writeActions:['externalAgents.save','externalAgents.remove'],
    keywords:['ACP','Constellation','Instance URL','Instance discovery','agent connection','external assistant','Canvas','Outputs','Decision Cards','Owner Outbox','poller'],
    sections:[section('External agents',[
     control('Connect Constellation Instance (URL)',['discover Instance identity','token file','private assistant outbox'],['externalAgents.discoverInstance'],['externalAgents.save']),
     control('Add external agent',['ACP agent','agent command'],['externalAgents.list'],['externalAgents.save']),
     control('Remove connection',['disconnect agent'],['externalAgents.list','externalAgents.get'],['externalAgents.remove']),
    ])],
   }),
   page('advanced','Advanced','Configuration and diagnostics on this Amplifier',{
    keywords:['advanced settings','full configuration'],
    sections:[section('Advanced settings',[control('Advanced',['full configuration','developer settings'])])],
   }),
   page('model-capacity','Model capacity','Model call waiting on this Amplifier',{
    parent:'advanced',keywords:['maximum waiting model calls','wait time','unlimited waiting'],
    sections:[section('Model capacity',[
     control('Maximum waiting model calls',['call limit']),
     control('Maximum wait in seconds',['wait timeout']),
     control('Use unlimited waiting',['no count limit','no time limit']),
    ])],
   }),
   page('providers','Provider configuration','Provider configuration on this Amplifier',{
    parent:'advanced',readActions:['providers.list','providers.models'],writeActions:['providers.save','providers.remove','providers.reorder','providers.finishSetup','providers.login','providers.credentials'],
    keywords:['custom provider','API key source','module source','configuration JSON'],
    sections:[section('Provider configuration',[
     control('Provider instance name',['provider name'],['providers.list'],['providers.save']),
     control('Default model',['model ID'],['providers.list','providers.models'],['providers.save','providers.finishSetup']),
     control('API key source',['environment variable','key file'],['providers.list'],['providers.save','providers.credentials']),
    ])],
   }),
   page('routing','Model rules','Model routing on this Amplifier',{
    parent:'advanced',readActions:['routing.list'],writeActions:['routing.save'],
    keywords:['routing profile','model choice','role routing'],
    sections:[section('Model rules',[
     control('Routing profile',['model routing','profile'],['routing.list'],['routing.save']),
     control('Add another model choice',['model preference','ordered models'],['routing.list'],['routing.save']),
     control('Routing matrix JSON',['routing matrix','JSON'],['routing.list'],['routing.save']),
    ])],
   }),
   page('app-bundles','Configured bundles','App capabilities on this Amplifier',{
    parent:'advanced',readActions:['bundles.list'],writeActions:['bundles.toggle','bundles.reorder','bundles.remove'],
    keywords:['configured bundles','composition order','capabilities'],
    sections:[section('Configured bundles',[
     control('Composition order',['bundle order','running modules'],['bundles.list'],['bundles.reorder']),
     control('Remove bundle',['remove capability'],['bundles.list'],['bundles.remove']),
    ])],
   }),
   page('add-bundles','Discover bundles','Available app capabilities',{
    parent:'advanced',readActions:['bundle.discover'],writeActions:['bundles.add'],
    keywords:['discover bundles','repository URL','add capability'],
    sections:[section('Discover bundles',[
     control('Repository or bundle URL',['GitHub URL','bundle source'],['bundle.discover'],['bundles.add']),
     control('Register bundle',['add capability'],['bundle.discover'],['bundles.add']),
    ])],
   }),
   page('defaults','Conversation defaults','New chats on this Amplifier',{
    parent:'advanced',readActions:['bundles.list'],writeActions:['bundle.default'],
    keywords:['default bundle','new chat setup','model defaults'],
    sections:[section('Conversation defaults',[control('Default bundle',['new chat capabilities'],['bundles.list'],['bundle.default'])])],
   }),
   page('registries','Module & source registries','Module and bundle sources on this Amplifier',{
    parent:'advanced',readActions:['modules.diagnostics'],writeActions:['modules.save','modules.reconcile'],
    keywords:['module registry','bundle registry','source'],
    sections:[section('Registries',[control('Module & source registries',['module sources','bundle sources'],['modules.diagnostics'],['modules.save','modules.reconcile'])])],
   }),
   page('tool-connections','Tool connections','MCP connections on this Amplifier',{
    parent:'advanced',writeActions:['smartTools.configure','smartTools.connect','smartTools.disconnect'],
    keywords:['MCP','connected tools','service connections'],
    sections:[section('Tool connections',[control('MCP connections',['MCP servers','connected services'],[],['smartTools.configure','smartTools.connect','smartTools.disconnect'])])],
   }),
   page('ready-conversations','Ready conversations','Conversation retention on this Amplifier',{
    parent:'advanced',writeActions:['runtime.retention.update'],
    keywords:['conversation readiness','retention'],
    sections:[section('Ready conversations',[control('Ready conversations',['retain conversations','runtime retention'],[],['runtime.retention.update'])])],
   }),
  ]},
  {id:'computers',title:'Computers & connections',pages:[
   page('computers','Computers','Computer connections through Amplifier Reach',{
    readActions:['computers.list'],writeActions:['computers.connect','computers.select','computers.setClientDefault'],
    keywords:['desktop','browser use','computer use','Reach','browser default'],
    sections:[section('Computers',[
     control('Connected computers',['computer access','browser access'],['computers.list'],['computers.select']),
     control('Default for this browser',['browser default','default computer','remote computer'],['computers.list'],['computers.setClientDefault']),
     control('Connect a computer',['Amplifier Reach','setup'],['computers.list'],['computers.connect']),
    ])],
   }),
   page('linked-instances','Linked instances','Connections between Amplifiers',{
    parent:'computers',readActions:remoteInstallReads,writeActions:remoteInstallWrites,
    keywords:['another Amplifier','remote computer','linked service','Desktop Companion','Tempo','set up another Linux computer','SSH','Tailscale','remote install'],
    sections:[section('Linked instances',[control('Connections between Amplifiers',['link computer','remote','install on Linux','SSH'],remoteInstallReads,remoteInstallWrites)])],
   }),
   page('remote-sign-in','Sign-in from other devices','Browsers on other devices',{
    keywords:['password','remote sign-in','another device','browser sign-in','LAN','Tailnet'],
    sections:[section('Sign-in from other devices',[control('Set or change the password',['password','remote sign-in','other devices'],[],[],null,'sign-in-password')])],
   }),
  ]},
  {id:'appearance',title:'Appearance & notifications',pages:[
   page('appearance','Appearance','Global and This browser appearance profiles remain separate',{
    readActions:['appearance.preferences.read'],writeActions:['appearance.preferences.update','appearance.preferences.select'],
    keywords:['theme','color','font','readability','chat width','plan location'],
    sections:[
     section('Look and readability',[
      control('Color mode',['light','dark','system'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Density',['comfortable','compact'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Interface detail',['Focused','Balanced','Detailed','minimal'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Background decorations',['background'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Accent color',['appearance accent'],['appearance.preferences.read'],['appearance.preferences.update']),
     ]),
     section('Chat layout',[
      control('Chat width',['maximum width','full width','percentage'],[],[],'This browser'),
      control('Navigation starts',['sidebar open','sidebar closed'],[],[],'This browser'),
      control('Canvas starts',['chat overview','canvas visibility'],[],[],'This browser'),
     ]),
     section('Conversation display',[
      control('Starting view',['Overview','One at a time'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Plan location',['inline in chat','Chat overview only'],['appearance.preferences.read'],['appearance.preferences.update']),
     ]),
     section('Work visibility',[
      control('Work detail',['Focused','Balanced','Detailed'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Work visibility',['Each step','After each turn'],['appearance.preferences.read'],['appearance.preferences.update']),
      control('Work metrics',['execution metrics','work totals'],['appearance.preferences.read'],['appearance.preferences.update']),
     ]),
    ],
   }),
   page('notifications','Notifications','This app and optional phone connection',{
    readActions:['notifications.get','notifications.status'],writeActions:['notifications.save','notifications.configure','notifications.test','notifications.telegram.pairStart','notifications.telegram.pairPoll','notifications.telegram.pairCancel','notifications.telegram.approvePairing','notification.request'],
    keywords:['phone notifications','Telegram','BotFather','two-way replies','quiet hours','do not disturb','ntfy','browser notifications','alerts','response preview','test notification'],
    sections:[
     section('On this device',[
      control('On this device',['browser notifications','desktop notifications'],['notifications.get','notifications.status'],['notifications.save']),
      control('Questions & approvals',['needs input','decision alerts'],['notifications.get','notifications.status'],['notifications.save']),
      control('Response badge',['app badge','finished responses'],['notifications.get','notifications.status'],['notifications.save']),
     ]),
     section('Privacy & quiet hours',[
      control('Include a response preview',['Message detail','preview content','minimal','redaction'],['notifications.get','notifications.status'],['notifications.save','notifications.configure']),
      control('Quiet hours',['do not disturb','mute','schedule','timezone','urgent alerts'],['notifications.status'],['notifications.configure']),
     ]),
     section('Telegram',[
      control('Telegram',['Telegram notifications','BotFather','bot token','QR code','pair Telegram','phone alerts','silent'],['notifications.status'],['notifications.configure','notifications.telegram.pairStart','notifications.test']),
      control('Allow replies from my paired Telegram chat',['Two-way Telegram replies','Telegram replies','swipe reply','Who can message this bot','DM policy','allowlist','pairing code','approve sender'],['notifications.status'],['notifications.configure','notifications.telegram.approvePairing']),
      control('Send test',['Test notification','verify delivery','Telegram test','ntfy test'],['notifications.status'],['notifications.test']),
     ]),
     section('On another device',[
      control('Phone notifications',['On another device','ntfy','notification topic','another device'],['notifications.get','notifications.status'],['notifications.save','notifications.configure','notifications.test']),
      control('Topic name',['topic','subscribe on your phone'],['notifications.get','notifications.status'],[]),
      control('Notification server',['ntfy.sh','server & account'],['notifications.get','notifications.status'],['notifications.save','notifications.configure']),
     ]),
    ],
   }),
   page('companion','Companion','Desktop Companion on this computer',{
    keywords:['Desktop Companion','Tempo','avatar','floating','quick message','notices','crystal','clippy'],
    sections:[
     section('Desktop Companion',[
      control('Show Desktop Companion',['floating assistant','quick message'],[],[],'This computer'),
     ]),
     section('Avatar & look',[
      control('Desktop Companion shape',['Relay','Accord','D20','Crest','Meter','Clippy'],[],[],'This computer'),
      control('Glass finish',['Clear Glass','Smoked Dark'],[],[],'This computer'),
      control('Desktop Companion color',['palette','blue','cyan','amber','crimson','green','purple'],[],[],'This computer'),
      control('Preview state',['Idle','Working','Needs you'],[],[],'Preview only'),
     ]),
     section('Notices & activity',[
      control('Show notices',['Visible','On hover','Hidden'],[],[],'This computer'),
      control('Notice size',['Compact','Comfortable','Large'],[],[],'This computer'),
      control('Show ongoing work',['active tasks'],[],[],'This computer'),
      control('Group notices by computer',['linked machine'],[],[],'This computer'),
      control('Show computer names',['host headings'],[],[],'This computer'),
     ]),
    ],
   }),
  ]},
  {id:'updates',title:'Updates & repair',pages:[
   page('updates','Updates','This Amplifier installation',{
    readActions:['updates.check','updates.diagnostics'],writeActions:['updates.install','updates.waitForIdle','updates.cancelWait','updates.forceRestart','settings.update'],
    keywords:['version','release','restart','automatic updates','check frequency','update frequency','interval','update channel'],
    sections:[section('Updates',[
     control('Update Amplifier',['update now','restart to finish'],['updates.check'],['updates.install']),
     control('Update when idle',['wait for work to finish'],['updates.check'],['updates.waitForIdle','updates.cancelWait']),
     control('Check frequency',['update frequency','how often','interval','hourly','daily'],[],['settings.update']),
    ])],
   }),
   page('repair','Backup & repair','This Amplifier installation',{
    writeActions:['maintenance.backup'],
    keywords:['backup','reinstall','recovery','fix installation'],
    sections:[section('Backup & repair',[control('Create full backup',['backup'],[],['maintenance.backup'])])],
   }),
  ]},
  {id:'privacy',title:'Privacy & data',pages:[
   page('privacy','Privacy & files','Your work and access choices',{
    keywords:['privacy','file access','data retention'],
    sections:[section('Privacy & files',[control('Privacy & files',['access','storage','saved work'])])],
   }),
   page('access-approvals','App default for access & approvals','App defaults for new work',{
    parent:'privacy',readActions:['access.get'],writeActions:['access.set'],
    keywords:['access mode','approval prompts','full access'],
    sections:[section('Access defaults',[control('App default for access & approvals',['ask when needed','full access'],['access.get'],['access.set'])])],
   }),
   page('permissions','File access','File access on this Amplifier',{
    parent:'privacy',readActions:['permissions.get'],writeActions:['permissions.save'],
    keywords:['allowed folders','blocked folders','denied folders'],
    sections:[section('File access',[
     control('Allowed folders',['permitted folders'],['permissions.get'],['permissions.save']),
     control('Denied folders',['blocked folders'],['permissions.get'],['permissions.save']),
    ])],
   }),
   page('diagnostics','App diagnostic capture','Diagnostic capture on this Amplifier',{
    parent:'privacy',
    readActions:['diagnostics.records'],writeActions:['diagnostics.configure','diagnostics.retry','diagnostics.export'],
    keywords:['diagnostic capture','forwarding destinations','support'],
    sections:[section('Diagnostic capture',[
     control('Diagnostic capture',['recorded data','forwarding'],[],['diagnostics.configure']),
     control('Inspect local records',['session ID','stream filter'],['diagnostics.records'],['diagnostics.export']),
    ])],
   }),
   page('history','Saved work','Saved work on this Amplifier',{
    parent:'privacy',writeActions:['history.importFile','history.cleanup'],
    keywords:['chat export','conversation import','delete saved work'],
    sections:[section('Saved work',[
     control('Import a conversation file',['JSON','JSONL','restore chats'],[],['history.importFile']),
     control('Clean up saved work',['cleanup saved work','delete old history'],['history.cleanup'],['history.cleanup']),
    ])],
   }),
   page('storage','Storage','Storage on this Amplifier',{
    parent:'privacy',readActions:['storage.cleanup.read','storage.cleanup.preview'],writeActions:['storage.cleanup.save','storage.cleanup.run'],
    keywords:['disk','files','cleanup','automatic cleanup'],
    sections:[section('Storage & cleanup',[
     control('Automatic cleanup',['unused copies','retention','size target'],['storage.cleanup.read'],['storage.cleanup.save']),
     control('Review unused copies',['cleanup preview'],['storage.cleanup.preview'],[]),
     control('Clean up now',['remove unused copies'],['storage.cleanup.preview'],['storage.cleanup.run']),
    ])],
   }),
   page('reset','Reset','Preferences or saved setup and access; chats and files stay',{
    parent:'privacy',writeActions:['maintenance.reset','maintenance.resetCleanup'],
    keywords:['reset preferences','start fresh','reset connections'],
    sections:[section('Reset',[control('Reset',['restore defaults','start fresh'],[],['maintenance.reset','maintenance.resetCleanup'])])],
   }),
  ]},
 ],
 advancedGroups:[
  {title:'AI configuration',description:'Model rules, provider setup, and capacity.',pages:['providers','routing','model-capacity']},
  {title:'Bundles & modules',description:'Composition, discovery, defaults, and registries.',pages:['app-bundles','add-bundles','defaults','registries']},
  {title:'Tool connections',description:'MCP connections, installation sources, and authentication.',pages:['tool-connections']},
  {title:'Development & agents',description:'Test environments, terminal tools, and external agents.',pages:['testing','automation','external-agents','install-app']},
  {title:'Performance & runtime',description:'Conversation readiness and runtime behavior.',pages:['ready-conversations']},
  {title:'Troubleshooting & recovery',description:'Diagnostics, backups, repair, and reset options.',pages:['diagnostics','repair','reset']},
 ],
};