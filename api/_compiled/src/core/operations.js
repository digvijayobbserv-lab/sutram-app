// Shared protocol. Database permissions and invariants remain authoritative.
export const collections = [
  'projects','team','work','files','contracts','schedules','gates','invoices','payments','balances','outbox','audit',
]         ;
export const commands = [
  'project','status','assign','reserve','work','complete','contract','schedule','historical_invoice','payment','verify_payment',
]         ;
                                                    
                                              
                                                                           
                               
                                                                                     
                                                                                          
                                                                               
                           
 
export const operationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


//# sourceURL=src\core\operations.ts