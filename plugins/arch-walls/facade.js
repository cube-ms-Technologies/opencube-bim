// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Hooks for a curtain wall's facade (its grid of panels and profile bars), filled in by
// arch-curtain-walls when it starts. Without it a curtain wall is the plain kind (curtain.js) and
// what a wall keeps of its facade is left untouched.
                                                                    
                                                                   
                                                                        
                                       
                                          

/** What a facade's layout is to the walls (g.facade): arch-curtain-walls works it out, and reads the rest of it. */
                                         
/** A profile bar or a panel of a facade as IFC writes it (facade.pieces): its role, name and profile, its material and its triangles. */
                                                                                                                         
/** The hooks: each null until arch-curtain-walls fills it in. */
                              
                                                                     
                                           
                                                                                              
                                               
                                                                                                           
                                            
                                   
 
export const facade              = {
  of: null,         // (regen, wall, g): works the facade out and puts it on the wall's geometry (g.facade)
  parts: null,      // (g) -> its 3D parts
  plan: null,       // (g, id, push, ht, cutZ) -> true where it drew the wall in the plan
  pieces: null,     // (g) -> its bars and panels, for IFC
  typeParams: null, // (type, { TYPE_IDENT }) -> a curtain wall type's settings
  edit: null,       // (wall): what a double-click on one in a section or in 3D does
  kit: null,        // (doc): brings into the project the profile bars a facade type picks from
};
