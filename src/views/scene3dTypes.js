// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The types of the 3D scene (src/views/scene3d.ts): three.js's objects as it holds them, what an element's
// object in it is, what a frame is prepared with, and what picking gives. scene3d.ts exports them too.
                                    
                                                        
                                             
                                                                   
                                                    

// three.js's objects as the scene holds them (types/vendor/three declares them). Code that looks at
// each object in turn (traverse, a group's children) tells what it is by three.js's flags (isMesh,
// isInstancedMesh, isLineSegments), as three.js does: these types say that an object has none of the
// flags of the other kinds, and that only a mesh or lines have a geometry and a material.
/** A three.js Mesh, or an InstancedMesh (one shape drawn at many places): isInstancedMesh says which. */
                                                                                                                                                       
/** An element's edges: three.js LineSegments. */
                                                                                             
/** A three.js object of the scene: a mesh, edges, or another (a Group, a light), which has no geometry or material. */
                                                                                                                                                                                     
/** A three.js Group. */
                                
/** A Group that holds only objects of one kind (its children). */
                                                                                        
/** A three.js Material. */
                                      
/** A material the scene makes: every one has a colour (MeshBasicMaterial and MeshLambertMaterial for faces, LineBasicMaterial for edges). */
                                                                                                           
/** A three.js BufferGeometry. */
                                                  
/** A three.js Box3. */
                              
/** A three.js Vector3. */
                                    
/** A three.js camera: a PerspectiveCamera or an OrthographicCamera, as isPerspectiveCamera or isOrthographicCamera says. */
                                                                                                                                                         
/** A three.js WebGLRenderer. */
                                                
/** A three.js Raycaster. */
                                        

/** Triangle positions: the x, y, z of each corner, nine numbers a triangle, in millimetres. */
                                                

/** A part as a 3D view draws it (src/geometry/solids.js, planeExtras.js): its triangles, in one material. */
                                      
                 
                                                                                                                                                         
                     
                                                                                                         
                   
 

/** The parts of an element at a detail level, as the parts cache keeps them (getParts). */
                                                                                             

/** A shape placed by matrices, held once for every element that draws it (Scene3D.shape). */
                            
                                           
                 
                      
                                                     
                               
                                                 
               
                                                                     
               
 

/** An element as the scene holds it (Scene3D.objs): its group of meshes and edges, and what they were built from. */
                           
                                                                                                 
                               
                                                           
                 
                                                                                                               
               
                  
              
                   
                                                             
                    
                                                    
                       
                                                                                             
                    
                                                                 
                  
 

/** What a view hides for the while (Hide / Isolate Temporarily): ids and classes hidden, or the only ones shown. */
                                                                                                                        

/** How far sync has got: done, or how many of the elements it has looked at. */
                                                                                    

/** A preview shown in place of an element being edited or drawn: what it is (its key), its parts, and whether it is tinted blue (a new element). */
                                                                                              

/**
 * How prepare styles a frame (see prepare). Tools and plugins add their own (sceneOpts): every option
 * counts in what decides whether the elements are styled again.
 */
                              
                                                                          
                 
                          
                         
                                                                         
                   
                                                                                      
                            
                                                              
                      
                                  
                   
                                                                                                 
                  
                       
                                                              
                            
                                                                                                                            
                        
                           
                                
                        
                                                                                       
                  
                               
                                                                                         
                  
                  
                        
                                                                         
                                       
                                                     
                      
                         
 

/** A Graphic Override as 3D views draw it (src/model/overrides.js override3d). */
                                                                    

/** An element's look in a frame worked out once for all of them (prepare, styleEl). */
                                                                                                                                                                         

/** An element inside a placed link picked out (markLinked): the link element, the element in it, and why. */
                                                                            

/** The boxes of every element mesh (world metres, 6 numbers each), indexed (pickIndex): each mesh and its element's object, in the boxes'
 *  order; what was built since it was made, indexed beside it (more), and its objects as a set (known). */
                                                                                                                                                      

/** What a ray meets on a mesh, as three.js's raycasting gives it (and indexedRaycast): in world metres. */
                      
                   
                 
               
                                                                                   
                                                                                            
                                                                                                                               
                    
 
