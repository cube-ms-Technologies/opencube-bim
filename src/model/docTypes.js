// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The project document's records, and its transactions and changes, as types (src/model/doc.js, which
// gives them out as its own).
                                                          
                                         
                                                                                                                               
                                                                     

// ---------------------------------------------------------------- the records, as types
// A record is plain JSON. Its id and the few fields every record of its collection has are typed;
// the rest are its class's, its kind's or a plugin's own, and open.

/**
 * Fields as a record, a patch or a setting holds them, open: plugins add fields of their own, and the code
 * that reads a field knows the class it belongs to. (Rec types its fields unknown, to be read through
 * ./fields.js; OpenFields is for the code that only carries fields along: copies, patches, diffs.)
 */
// biome-ignore lint/suspicious/noExplicitAny: open by design (plugins add fields); each field is typed where it is read
                                                  

/** A record of any collection: its id, and the fields its kind gives it. */
                      
                                      
             
                                                                                                                 
 

/** An element: anything placed in the project, of one class. Its other fields are its class's. */
                                                        
                                                           
              
                             
                   
                                                         
                  
                                                                                          
                             
                                                                          
                  
 

/** A storey: an element of the class 'level'. */
                                              
               
               
                                                             
                    
 

/** A type: the shared settings of elements of one class. */
                                                  
                                          
              
               
                                       
                  
 

/** A material. */
                                                          
               
 

/** A view: a plan, a section, a 3D view, a schedule, a sheet, a View Standard (./views.js, ./viewLinks.js). */
                                                  
                                                                                           
               
               
 

/** The record each collection holds, by the collection's name (COLLS). */
                                
                       
                 
                         
                 
                                                                                          
                         
                            
                               
                                                 
                          
                                                                                       
              
 
/** The name of a collection. */
                                       
/** The record a collection holds. */
                                                     
/** The document's collections (doc.c): each a Map of its records by id, in the document's order. */
                                                                 
/** Any one collection, whatever its records. */
                                      
/** A field as a draft or a patch gives it: a list, or a list in it, may be a read-only one (what is written is a copy). */
                                                                    
/** A record's fields, its id left out, as a draft or a patch gives them. */
                                                                               
/** A record to add: its fields, and its id where it has one (add makes one, and writes it into the draft, where it has none). */
                                                                         
/** Fields to write on a record: each one given is written, and one given as undefined is taken out. The id never changes. */
                                                                                 

/** The project's settings as one object (doc.settings): its settings records put together, keyed as SETTINGS_RECORDS says, and the rest. */
                                              
                                                  
                     
                                                                          
                                       
                                     
                        
                                                          
                       
 

/** A blob as a project file holds it: text as it is, bytes as base64 (src/kernel/blobs.js packBlob). */
                             
                
                  
 

/** What a saved project says of a plugin that wrote it: its version, and the schema of its records. */
                              
                   
                  
 

/** A project as JSON (toJSON, and what load reads): each collection an object of its records by id, and what the file carries beside them. */
                                                                          
                                                                           
                  
                        
                   
                                                                    
                                   
                                        
                                         
                // (and anything else the file holds)

/** Where the data of the project's blobs is kept (src/kernel/blobs.js): a MemoryBlobStore, or a store that offers the same calls. */
                                                                                                     

/** Who makes a document: their client id and name (src/app.js), and the store its blobs go to (a MemoryBlobStore where none is given). */
                           
                    
                
                    
 

// ---------------------------------------------------------------- transactions and changes, as types

/** A change to one record: the record before and after it (undefined, or left out, on the side where there is none). */
                         
             
             
               
              
                                                                                                                                                               
               
                                                                             
                 
                                                                                                 
                     
                                                                               
                               
                                
          
                                                                                                                   
                    
                            
                   
 

/** One operation of a change set: on one record, or on one top-level field of it (src/kernel/changes.js). */
                   

/** What a committed transaction did, as the others are sent it and a history keeps it: who, when, what it was called, and its operations. */
                            
               
                                                                     
                 
                   
               
               
               
                                 
                                                     
                     
                                                          
               
                                                                            
                     
 

/** A record as a transaction found it, before it first wrote it. */
                           
             
             
                          
 

/** A transaction begun inside another: the records written before it began, and each as it stood then once written again after. */
                            
                    
                                      
 

/** The ids of collections, in their order: where records stood before some were taken out. */
                                               

/** The open transaction (doc.tx). */
                     
               
                                                                       
                
                                                    
                                 
                                     
               
                     
                                                       
                        
                                               
                    
 

/** A step of the undo and redo stacks: one transaction, or several made one (squashUndo). */
                           
               
                                                                                   
                    
                                     
               
                                  
                     
                                                      
               
                                                                   
                
                                                                                  
                    
                      
 

/** A change set of ours the server has yet to confirm. */
                          
               
               
                    
                                                                                                 
                         
               
                 
                                                                                                                               
                                                                                                                                   
 

/** A pending change to one record, with the change set it is part of. */
                                
             
             
 

/** What the server sends, in its order: someone else's change set, one of ours confirmed, or one of ours refused. */
                           
                                    
                                              
                                                     

/** A record, or a field of one, that Undo or Redo left as it was. */
                          
             
             
                 
                             
 

/** What the document's 'change' event gives: the records that changed, and how. */
                              
                    
               
                                                                                  
                                            
                
                                                                                                                       
                   
                            
 

/** What the document's bus tells, by event: what each listener is given. */
                            
                                                                                                                       
                      
                                         
                    
                                               
                  
                                          
                                                                   
                                                                                    
                                                                                                   
                                                                                                                             
                                                                            
                                                               
                                                                           
                                        
                                     
                                                                                                                
                                              
 
