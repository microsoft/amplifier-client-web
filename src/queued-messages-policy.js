export function afterTurnMessageError(deliveryMode,session,sharedConversation,granted){
 if(deliveryMode!=='after_turn')return '';
 if(sharedConversation)return 'Shared rooms cannot queue a message for after this turn. Send it to the room directly.';
 return !session||granted?'This chat cannot queue a message for after this turn. Send it now.':'';
}