import React, { useEffect } from 'react'
import './App.css';
import { Editor } from '@monaco-editor/react';
import {MonacoBinding} from "y-monaco"
import {useRef, useMemo, useState} from 'react'
import * as Y from 'yjs';
import {SocketIOProvider} from 'y-socket.io'

const App = () => {

  const editorRef = useRef(null);
  const [userName, setUserName] = useState(()=>new URLSearchParams(window.location.search).get('username') || '');
  
  const [users, setUsers] = useState([]);
  
  const ydoc = useMemo(()=>new Y.Doc(),[]);
  const yText = useMemo(()=> ydoc.getText('monaco'), [ydoc]);

  
  const handleMount = (editor)=>{
    editorRef.current = editor;
    new MonacoBinding(
      yText,
      editorRef.current.getModel(),
      new Set([editorRef.current]),
    )

  }
  const handleJoin=(e)=>{
    e.preventDefault();
    setUserName(e.target.userName.value);
    window.history.pushState({}, "", "?username="+e.target.userName.value);
    
  }


  useEffect(()=>{
    if(userName){
      const provider = new SocketIOProvider('http://localhost:3000', 'monaco', ydoc, {autoConnect:true});
      
      provider.awareness.setLocalStateField('user', {userName});
      const states = Array.from(provider.awareness.getStates().values());
      setUsers(states.filter(state=>state && state.user.userName).map(state => state.user));
      
      provider.awareness.on('change', ()=>{
        const states = Array.from(provider.awareness.getStates().values());
        setUsers(states.filter(state=>state && state.user.userName).map(state => state.user));
      })

      function handleBeforeUnload(){
        provider.awareness.setLocalStateField('user', null);
      }
      window.addEventListener('beforeunload', handleBeforeUnload);
      
      return ()=>{
        provider.disconnect();
        window.removeEventListener('beforeunload', handleBeforeUnload);
      }
    }
  },[userName])


  if(!userName){
    return (
      <main className='h-screen w-full bg-gray-950 flex gap-4 p-4 items-center justify-center'>
        <form onSubmit={handleJoin} className='flex flex-col gap-4'>
        
          <input type="text"
                  placeholder='Enter your username'
                  className='p-2 rounded-lg bg-gray-800 text-white'
                  name = 'userName'
          />
          <button
            className='p-2 rounded-lg bg-amber-50 text-gray-950 font-bold'
          >
            Join
          </button>
        
        </form>

      </main>
    )
  }




  return (
    <main
      className="h-screen w-full bg-gray-950 flex gap-4 p-4"
    >
      <aside
        className='h-full w-2/5 bg-amber-50 rounded-lg'
      >
        <h2 className='text-2xl font-bold p-4 border-b border-gray-300'>Users</h2>
        <ul className='p-4'>
          {users.map((user, index)=>
            <li key={index} className='p-2 bg-gray-800 text-white rounded mb-2'>
              {user.userName}
            </li>
          )}
        </ul>
      </aside>

      <section
        className='w-3/4 bg-neutral-800 rounded-lg overflow-hidden'
      >
        <Editor
          height="100%"
          defaultLanguage='javascript'
          defaultValue='// some comment'
          theme='vs-dark'
          onMount={handleMount}
        />
      </section>
    </main>
  )
}

export default App