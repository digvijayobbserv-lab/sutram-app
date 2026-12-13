import {handleRegistrationResearch} from '../../server/registrationResearch.ts';

export default (req:Request,context:{ip:string})=>handleRegistrationResearch(req,context.ip);
export const config={path:'/api/registration/research'};
